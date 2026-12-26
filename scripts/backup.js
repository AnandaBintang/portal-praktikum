/**
 * Backup database + folder unggahan ke backups/portal-<timestamp>/ (BACKUP_DIR, BACKUP_KEEP).
 *   pnpm backup
 * Jadwalkan lewat cron; lihat docs/operasi.md. Memakai DB_ADMIN_* bila ada (butuh SELECT, LOCK TABLES, TRIGGER).
 */
import "../server/env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBackup } from "../server/backup.js";
import { adminDbConfig } from "../server/migrate.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  const dir = await createBackup({
    outDir: process.env.BACKUP_DIR || path.join(root, "backups"),
    dbConfig: adminDbConfig(),
    uploadsDir: path.join(root, "uploads"),
    keep: Number(process.env.BACKUP_KEEP) || 14,
  });
  console.log(`Backup selesai: ${dir}`);
} catch (err) {
  console.error(`Backup GAGAL: ${err.message}`);
  process.exitCode = 1;
}
