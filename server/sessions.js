/**
 * Sesi pengelola: token acak di cookie HttpOnly, hash SHA-256 disimpan di
 * tabel sessions. Kedaluwarsa bergulir (idle) dihitung di database (UTC).
 */
import { createHash, randomBytes } from "node:crypto";
import { getPool } from "./db.js";
import { userFromRow } from "./mysqlRead.js";

const COOKIE = "portal_session";
const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES) || 480;
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MANAGER_ROLES = new Set(["admin", "dosen", "asprak"]);

/** Token acak disimpan sebagai hash saja. */
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const pool = getPool();
  await pool.execute("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()");
  await pool.execute(
    "INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))",
    [hashToken(token), userId, IDLE_MINUTES]
  );
  return token;
}

/** Pengguna pemilik sesi yang masih berlaku (sekaligus memperpanjangnya), atau null. */
async function findSessionUser(token) {
  const pool = getPool();
  const id = hashToken(token);
  const [rows] = await pool.query(
    "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP() AND u.is_active = 1",
    [id]
  );
  if (!rows[0]) return null;
  await pool.execute(
    "UPDATE sessions SET expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id = ?",
    [IDLE_MINUTES, id]
  );
  return userFromRow(rows[0]);
}

export const destroySession = (token) =>
  getPool().execute("DELETE FROM sessions WHERE id = ?", [hashToken(token)]);

/** Cabut semua sesi pengguna, kecuali token yang dipertahankan. */
export const destroyOtherSessions = (userId, keepToken) =>
  getPool().execute("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [userId, hashToken(keepToken)]);

export function readSessionToken(req) {
  const entry = String(req.headers.cookie || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`));
  return entry ? entry.slice(COOKIE.length + 1) : "";
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  // Aktifkan (COOKIE_SECURE=1) bila portal dilayani lewat HTTPS.
  secure: process.env.COOKIE_SECURE === "1",
});

export const setSessionCookie = (res, token) =>
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: COOKIE_MAX_AGE_MS });

export const clearSessionCookie = (res) => res.clearCookie(COOKIE, cookieOptions());

// code membedakan 401 sesi pengelola dari 401 PIN mahasiswa (yang tidak ber-code) bagi frontend.
const unauthorized = (res, message = "Sesi tidak valid atau telah berakhir. Silakan login kembali.") =>
  res.status(401).json({ success: false, code: "SESSION_REQUIRED", message });

/** Mengisi req.user dan req.sessionToken; 401 bila tidak ada sesi yang berlaku. */
export async function loadSession(req, res, next) {
  const token = readSessionToken(req);
  const user = token ? await findSessionUser(token) : null;
  if (!user) return unauthorized(res);
  req.user = user;
  req.sessionToken = token;
  next();
}

/** Sesi berlaku, peran pengelola, dan password bukan lagi password awal. */
export async function requireManager(req, res, next) {
  return loadSession(req, res, () => {
    if (!MANAGER_ROLES.has(req.user.role)) {
      return res.status(403).json({ success: false, message: "Akses pengelola ditolak." });
    }
    if (req.user.mustChangePassword) {
      return res.status(403).json({
        success: false,
        code: "PASSWORD_CHANGE_REQUIRED",
        message: "Ganti password Anda terlebih dahulu.",
      });
    }
    next();
  });
}

/** Untuk route publik yang menampilkan lebih banyak kepada pengelola: req.manager terisi bila ada sesi pengelola yang sah. */
export async function loadOptionalManager(req, _res, next) {
  const token = readSessionToken(req);
  const user = token ? await findSessionUser(token) : null;
  req.manager = user && MANAGER_ROLES.has(user.role) && !user.mustChangePassword ? user : null;
  next();
}
