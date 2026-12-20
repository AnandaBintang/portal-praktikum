/**
 * Bagikan password awal per akun pengelola.
 *   pnpm set-passwords              -> semua akun yang belum punya password valid / wajib ganti
 *   pnpm set-passwords admin ani    -> akun tertentu (reset password)
 * Setiap akun mendapat password acak sendiri; pemiliknya wajib menggantinya saat login pertama.
 * Password dicetak sekali ke terminal dan tidak disimpan di mana pun (hanya hash-nya).
 */
import "../server/env.js";
import { randomBytes } from "node:crypto";
import { getPool } from "../server/db.js";
import { listPendingUsers, listUsersByUsername, setTemporaryPassword } from "../server/userStore.js";

const usernames = process.argv.slice(2);
try {
  const users = usernames.length ? await listUsersByUsername(usernames) : await listPendingUsers();
  const missing = usernames.filter((u) => !users.some((r) => r.username.toLowerCase() === u.toLowerCase()));
  if (missing.length) console.error(`Akun tidak ditemukan: ${missing.join(", ")}`);
  if (users.length === 0) console.error("Tidak ada akun yang perlu diberi password awal.");

  for (const u of users) {
    const password = randomBytes(12).toString("base64url");
    await setTemporaryPassword(u.id, password);
    console.log(`${u.username}\t${password}`);
  }
  if (missing.length) process.exitCode = 1;
} finally {
  await getPool().end();
}
