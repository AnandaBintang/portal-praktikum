/**
 * Runner migrasi skema: db/migrations/NNNN_nama.sql dijalankan berurutan tepat satu kali,
 * tercatat di tabel schema_migrations (versi, checksum, waktu).
 *
 *  - Database kosong: db/schema.sql (skema terkini) dibuat, semua migrasi dicatat sebagai baseline.
 *  - Database lama tanpa schema_migrations: diadopsi. Tiap pernyataan dijalankan; galat "sudah ada"
 *    (kolom/tabel/indeks sudah terpasang) dilewati karena perubahannya sudah berlaku.
 *  - Selain itu setiap galat menghentikan runner dan migrasi itu tidak dicatat.
 * ponytail: DDL MySQL tidak transaksional; migrasi yang gagal di tengah file harus dirapikan manual.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { loopbackAuth } from "./db.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MIGRATIONS_DIR = path.join(ROOT, "db/migrations");
export const SCHEMA_FILE = path.join(ROOT, "db/schema.sql");

// ER_TABLE_EXISTS, ER_DUP_FIELDNAME, ER_DUP_KEYNAME, ER_BAD_FIELD (kolom lama sudah dibuang), ER_CANT_DROP_FIELD_OR_KEY
const ALREADY_APPLIED = new Set([1050, 1060, 1061, 1054, 1091]);

/** Koneksi dari DB_*; DB_ADMIN_USER/DB_ADMIN_PASSWORD (hak DDL) dipakai bila ada. */
export function adminDbConfig(env = process.env) {
  return {
    host: env.DB_HOST || "127.0.0.1",
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_ADMIN_USER || env.DB_USER || "praktikum_user",
    password: env.DB_ADMIN_USER ? env.DB_ADMIN_PASSWORD || "" : env.DB_PASSWORD || "",
    database: env.DB_NAME || "praktikum",
  };
}

export const connect = (config = adminDbConfig()) =>
  mysql.createConnection({ ...config, dateStrings: true, ...loopbackAuth(config.host) });

/** Pecah berkas SQL menjadi pernyataan; komentar baris `--` dibuang. */
export function splitStatements(sql) {
  const text = sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  return text
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function listMigrations(dir = MIGRATIONS_DIR) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const sql = fs.readFileSync(path.join(dir, file), "utf8");
      return { version: file.slice(0, 4), name: file.slice(5, -4), file, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
}

async function ensureTable(conn) {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version CHAR(4) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    checksum CHAR(64) NOT NULL,
    applied_at DATETIME NOT NULL,
    adopted TINYINT(1) NOT NULL DEFAULT 0
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

const record = (conn, m, adopted) =>
  conn.execute(
    "INSERT INTO schema_migrations (version, name, checksum, applied_at, adopted) VALUES (?, ?, ?, UTC_TIMESTAMP(), ?)",
    [m.version, m.name, m.checksum, adopted ? 1 : 0]
  );

/** Terapkan migrasi yang belum terpasang. Mengembalikan { mode, applied: [versi], skipped: [versi] }. */
export async function migrate(conn, { dir = MIGRATIONS_DIR, schemaFile = SCHEMA_FILE, log = () => {} } = {}) {
  await ensureTable(conn);
  const migrations = listMigrations(dir);
  const [rows] = await conn.query("SELECT version FROM schema_migrations");
  const done = new Set(rows.map((r) => r.version));
  let mode = "upgrade";
  const applied = [];
  const skipped = [];

  if (done.size === 0) {
    const [tables] = await conn.query("SHOW TABLES LIKE 'students'");
    if (tables.length === 0) {
      mode = "fresh";
      log("Database kosong: membuat skema terkini dari schema.sql");
      for (const statement of splitStatements(fs.readFileSync(schemaFile, "utf8"))) await conn.query(statement);
      for (const m of migrations) {
        await record(conn, m, false);
        applied.push(m.version);
      }
      return { mode, applied, skipped };
    }
    mode = "adopt";
    log("Database lama tanpa catatan versi: diadopsi (perubahan yang sudah berlaku dilewati)");
  }

  for (const m of migrations) {
    if (done.has(m.version)) continue;
    log(`Menerapkan ${m.file}`);
    let skippedStatements = 0;
    for (const statement of splitStatements(m.sql)) {
      try {
        await conn.query(statement);
      } catch (err) {
        if (mode === "adopt" && ALREADY_APPLIED.has(err.errno)) {
          skippedStatements += 1;
          log(`  dilewati (sudah berlaku): ${err.sqlMessage}`);
          continue;
        }
        throw new Error(`Migrasi ${m.file} gagal: ${err.sqlMessage || err.message}\n  pada: ${statement.slice(0, 120)}`);
      }
    }
    await record(conn, m, skippedStatements > 0);
    (skippedStatements > 0 ? skipped : applied).push(m.version);
  }
  return { mode, applied, skipped };
}

/** Keadaan skema: versi terpasang, migrasi tertunda, dan berkas yang berubah sejak dipasang. */
export async function migrationStatus(conn, { dir = MIGRATIONS_DIR } = {}) {
  const migrations = listMigrations(dir);
  let rows = [];
  try {
    [rows] = await conn.query("SELECT version, name, checksum, applied_at, adopted FROM schema_migrations ORDER BY version");
  } catch (err) {
    if (err.errno !== 1146) throw err; // tabel belum ada: belum ada yang tercatat
  }
  const byVersion = new Map(rows.map((r) => [r.version, r]));
  return {
    current: rows.length ? rows[rows.length - 1].version : null,
    applied: rows.map((r) => ({ version: r.version, name: r.name, appliedAt: r.applied_at, adopted: Boolean(r.adopted) })),
    pending: migrations.filter((m) => !byVersion.has(m.version)).map((m) => m.file),
    modified: migrations.filter((m) => byVersion.has(m.version) && byVersion.get(m.version).checksum !== m.checksum).map((m) => m.file),
  };
}
