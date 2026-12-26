/**
 * Runner migrasi skema.
 *   pnpm migrate           -> terapkan migrasi yang belum terpasang
 *   pnpm migrate:status    -> tampilkan versi skema dan migrasi tertunda
 * Memakai DB_ADMIN_USER/DB_ADMIN_PASSWORD (hak DDL) bila diisi, kalau tidak DB_USER.
 */
import "../server/env.js";
import { connect, migrate, migrationStatus } from "../server/migrate.js";

const conn = await connect();
try {
  if (process.argv.includes("--status")) {
    const status = await migrationStatus(conn);
    console.log(`Versi skema: ${status.current ?? "(belum tercatat)"}  terpasang: ${status.applied.length}  tertunda: ${status.pending.length}`);
    for (const a of status.applied) console.log(`  ${a.version} ${a.name}  ${a.appliedAt}${a.adopted ? "  (diadopsi)" : ""}`);
    for (const p of status.pending) console.log(`  TERTUNDA ${p}`);
    for (const m of status.modified) console.log(`  BERUBAH sejak dipasang: ${m}`);
    if (status.pending.length > 0) process.exitCode = 1;
  } else {
    const result = await migrate(conn, { log: console.log });
    console.log(`Selesai (${result.mode}): ${result.applied.length} diterapkan, ${result.skipped.length} diadopsi.`);
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}
