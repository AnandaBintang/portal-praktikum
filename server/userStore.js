/** Akses tabel users untuk autentikasi pengelola. */
import { randomBytes } from "node:crypto";
import { getPool } from "./db.js";
import { userFromRow } from "./mysqlRead.js";
import { hashPassword, isHashed } from "./passwords.js";

/** { user, passwordHash, active } atau null. Username tidak peka huruf besar/kecil. */
export async function findUserByUsername(username) {
  const [rows] = await getPool().query("SELECT * FROM users WHERE LOWER(username) = ? LIMIT 1", [
    String(username).toLowerCase(),
  ]);
  return rows[0] ? { user: userFromRow(rows[0]), passwordHash: rows[0].password, active: Boolean(rows[0].is_active) } : null;
}

export async function getPasswordHash(userId) {
  const [rows] = await getPool().query("SELECT password FROM users WHERE id = ?", [userId]);
  return rows[0]?.password ?? null;
}

export async function setPassword(userId, password) {
  await getPool().execute("UPDATE users SET password = ?, must_change_password = 0 WHERE id = ?", [
    await hashPassword(password),
    userId,
  ]);
}

/** Password awal dari admin: berlaku sekali, pemilik wajib menggantinya saat login pertama. */
export async function setTemporaryPassword(userId, password) {
  const pool = getPool();
  await pool.execute("UPDATE users SET password = ?, must_change_password = 1 WHERE id = ?", [
    await hashPassword(password),
    userId,
  ]);
  await pool.execute("DELETE FROM sessions WHERE user_id = ?", [userId]);
}

/** Pengguna (id, username, name) yang masih wajib ganti password. */
export async function listPendingUsers() {
  const [rows] = await getPool().query(
    "SELECT id, username, name FROM users WHERE must_change_password = 1 ORDER BY username"
  );
  return rows;
}

export async function listUsersByUsername(usernames) {
  const [rows] = await getPool().query(
    "SELECT id, username, name FROM users WHERE LOWER(username) IN (?) ORDER BY username",
    [usernames.map((u) => u.toLowerCase())]
  );
  return rows;
}

/**
 * Password plaintext warisan (satu password bersama) tidak boleh dipakai login.
 * Diganti hash acak yang tak diketahui siapa pun; admin lalu membagikan password
 * awal per akun lewat `pnpm set-passwords`. Idempoten: akun ter-hash tidak disentuh.
 */
export async function lockLegacyPasswords() {
  const pool = getPool();
  const [rows] = await pool.query("SELECT id, password FROM users");
  let locked = 0;
  for (const row of rows) {
    if (isHashed(row.password)) continue;
    // AND password = ? : jangan menimpa bila instance lain sudah mengubahnya.
    const [result] = await pool.execute(
      "UPDATE users SET password = ?, must_change_password = 1 WHERE id = ? AND password = ?",
      [await hashPassword(randomBytes(32).toString("hex")), row.id, row.password]
    );
    locked += result.affectedRows;
  }
  return locked;
}

const account = (row) => ({ ...userFromRow(row), email: row.email ?? "", active: Boolean(row.is_active) });

export async function listUsers() {
  const [rows] = await getPool().query("SELECT * FROM users ORDER BY username");
  return rows.map(account);
}

/** null bila username sudah dipakai. */
export async function createUser({ username, password, name, role, prodi, assignedClasses, email }) {
  const id = `user-${randomBytes(8).toString("hex")}`;
  try {
    await getPool().execute(
      "INSERT INTO users (id, username, password, name, role, prodi, assigned_classes, must_change_password, email) VALUES (?,?,?,?,?,?,?,1,?)",
      [id, username, await hashPassword(password), name, role, JSON.stringify(prodi), JSON.stringify(assignedClasses), email]
    );
  } catch (err) {
    if (err?.code === "ER_DUP_ENTRY") return null;
    throw err;
  }
  return (await listUsers()).find((u) => u.id === id);
}

/** null bila akun tidak ada. Menonaktifkan sekaligus mengakhiri sesinya. */
export async function updateUser(id, { name, role, prodi, assignedClasses, active, email }) {
  const pool = getPool();
  const [result] = await pool.execute("UPDATE users SET name=?, role=?, prodi=?, assigned_classes=?, is_active=?, email=? WHERE id=?", [
    name,
    role,
    JSON.stringify(prodi),
    JSON.stringify(assignedClasses),
    active ? 1 : 0,
    email,
    id,
  ]);
  if (result.affectedRows === 0) return null;
  if (!active) await pool.execute("DELETE FROM sessions WHERE user_id = ?", [id]);
  return (await listUsers()).find((u) => u.id === id);
}
