/**
 * Backup dan restore: dump MySQL (gzip) + arsip folder unggahan, dalam satu folder bertimestamp.
 * Kata sandi dikirim lewat MYSQL_PWD (tidak muncul di daftar proses). Perlu mysqldump, mysql, dan tar di PATH.
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { connect } from "./migrate.js";

const run = promisify(execFile);
const BACKUP_DIR_PATTERN = /^portal-\d{8}-\d{6}-\d{3}$/;

const clientArgs = (cfg) => ["-h", cfg.host, "-P", String(cfg.port), "-u", cfg.user];
const clientEnv = (cfg) => ({ ...process.env, MYSQL_PWD: cfg.password || "" });

// portal-YYYYMMDD-HHMMSS-mmm (UTC): terurut leksikal, dan dua backup dalam satu detik tidak bertabrakan.
const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").slice(0, 19);

/** stdin: stream yang dialirkan ke proses; stdout: daftar stream tujuan (mis. [gzip, berkas]) bagi keluaran proses. */
function spawnAndWait(command, args, env, { stdin, stdout } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: [stdin ? "pipe" : "ignore", stdout ? "pipe" : "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (c) => (stderr += c));
    const finished = new Promise((res, rej) => {
      child.on("error", rej);
      child.on("close", (code) => (code === 0 ? res() : rej(new Error(`${command} keluar dengan kode ${code}: ${stderr.trim().slice(0, 300)}`))));
    });
    const streams = [];
    if (stdin) streams.push(pipeline(stdin, child.stdin));
    if (stdout) streams.push(pipeline(child.stdout, ...stdout));
    Promise.all([finished, ...streams]).then(() => resolve(), reject);
  });
}

/** Buat backup di outDir/portal-<timestamp>/ dan buang yang melebihi `keep` terbaru. Mengembalikan path folder backup. */
export async function createBackup({ outDir, dbConfig, uploadsDir, keep = 14 }) {
  fs.mkdirSync(outDir, { recursive: true });
  const dir = path.join(outDir, `portal-${stamp()}`);
  fs.mkdirSync(dir);
  try {
    await spawnAndWait(
      "mysqldump",
      [...clientArgs(dbConfig), "--single-transaction", "--routines", "--triggers", "--no-tablespaces", "--set-gtid-purged=OFF", "--default-character-set=utf8mb4", dbConfig.database],
      clientEnv(dbConfig),
      { stdout: [zlib.createGzip(), fs.createWriteStream(path.join(dir, "db.sql.gz"))] }
    );
    await run("tar", ["-czf", path.join(dir, "uploads.tar.gz"), "-C", uploadsDir, "."]);
    fs.writeFileSync(
      path.join(dir, "manifest.json"),
      JSON.stringify({ createdAt: new Date().toISOString(), database: dbConfig.database, files: ["db.sql.gz", "uploads.tar.gz"] }, null, 2)
    );
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true }); // backup setengah jadi tidak boleh tampak valid
    throw err;
  }
  const old = fs.readdirSync(outDir).filter((n) => BACKUP_DIR_PATTERN.test(n)).sort().slice(0, -keep);
  for (const name of old) fs.rmSync(path.join(outDir, name), { recursive: true, force: true });
  return dir;
}

/**
 * Arsip satu berkas (.tar berisi hasil backup) untuk penutupan semester. Memuat seluruh data,
 * termasuk hash password: perlakukan sebagai rahasia.
 */
export async function createArchive({ outFile, dbConfig, uploadsDir }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "portal-arsip-"));
  try {
    const dir = await createBackup({ outDir: work, dbConfig, uploadsDir });
    await run("tar", ["-cf", outFile, "-C", dir, "."]);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Pulihkan backup ke database dan folder unggahan tujuan. Menolak bila tujuan sudah berisi data
 * kecuali force: restore tidak boleh menimpa data hidup secara tak sengaja.
 */
export async function restoreBackup({ backupDir, dbConfig, uploadsDir, force = false }) {
  if (fs.statSync(backupDir, { throwIfNoEntry: false })?.isFile()) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "portal-pulih-"));
    try {
      await run("tar", ["-xf", backupDir, "-C", work]);
      return await restoreBackup({ backupDir: work, dbConfig, uploadsDir, force });
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }
  const dump = path.join(backupDir, "db.sql.gz");
  const uploads = path.join(backupDir, "uploads.tar.gz");
  if (!fs.existsSync(dump) || !fs.existsSync(uploads)) throw new Error(`Folder backup tidak lengkap: ${backupDir}`);

  const admin = await connect({ ...dbConfig, database: undefined });
  try {
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database.replace(/`/g, "")}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const [tables] = await admin.query(`SHOW TABLES FROM \`${dbConfig.database.replace(/`/g, "")}\``);
    if (tables.length > 0 && !force) throw new Error(`Database ${dbConfig.database} sudah berisi ${tables.length} tabel; gunakan force untuk menimpa.`);
  } finally {
    await admin.end();
  }
  if (fs.existsSync(uploadsDir) && fs.readdirSync(uploadsDir).length > 0 && !force) {
    throw new Error(`Folder unggahan ${uploadsDir} tidak kosong; gunakan force untuk menimpa.`);
  }

  await spawnAndWait(
    "mysql",
    [...clientArgs(dbConfig), "--default-character-set=utf8mb4", dbConfig.database],
    clientEnv(dbConfig),
    { stdin: fs.createReadStream(dump).pipe(zlib.createGunzip()) }
  );
  fs.mkdirSync(uploadsDir, { recursive: true });
  await run("tar", ["-xzf", uploads, "-C", uploadsDir]);
}
