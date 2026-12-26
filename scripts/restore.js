/**
 * Pulihkan backup.
 *   pnpm restore backups/portal-20261220-020000-000                      -> ke DB_NAME dan uploads/ (harus kosong)
 *   pnpm restore backups/portal-... --db praktikum_pulih --uploads /tmp/uploads-pulih
 *   tambahkan --force untuk menimpa tujuan yang sudah berisi
 */
import "../server/env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { restoreBackup } from "../server/backup.js";
import { adminDbConfig } from "../server/migrate.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const backupDir = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!backupDir) {
  console.error("Pemakaian: pnpm restore <folder-backup> [--db nama] [--uploads folder] [--force]");
  process.exit(2);
}
try {
  const dbConfig = { ...adminDbConfig(), ...(flag("--db") ? { database: flag("--db") } : {}) };
  await restoreBackup({
    backupDir: path.resolve(backupDir),
    dbConfig,
    uploadsDir: path.resolve(flag("--uploads") || path.join(root, "uploads")),
    force: args.includes("--force"),
  });
  console.log(`Restore selesai ke database ${dbConfig.database}. Jalankan pnpm migrate:status untuk memeriksa versi skema.`);
} catch (err) {
  console.error(`Restore GAGAL: ${err.message}`);
  process.exitCode = 1;
}
