/** Kanal notifikasi milik pengelola sendiri: alamat diverifikasi sebelum bisa dipakai memvalidasi. */
import { createHash, randomBytes, randomInt } from "node:crypto";
import express from "express";
import { getPool } from "./db.js";
import { asyncHandler as wrap } from "./http.js";
import { sendEmail } from "./mailer.js";
import { parseEmail } from "./notifications.js";
import { requireManager } from "./sessions.js";
import { hashLinkToken } from "./telegram.js";
import { emailAvailable, telegramAvailable } from "./validationRequests.js";

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

const hashCode = (userId, code) => createHash("sha256").update(`${userId}:${code}`).digest("hex");
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const router = express.Router();
router.use(wrap(requireManager), (req, res, next) =>
  // Formulir dari situs lain tidak bisa mengirim JSON tanpa preflight, jadi ini menutup CSRF.
  req.method === "GET" || req.headers["content-type"]?.startsWith("application/json") ? next() : fail(res, 415, "Kirim sebagai JSON.")
);

async function channelState(userId) {
  const [[row]] = await getPool().query(
    "SELECT email, verified_email, notify_email, telegram_chat_id, notify_telegram FROM users WHERE id = ?",
    [userId]
  );
  return {
    email: row.email ?? "",
    emailVerified: Boolean(row.verified_email),
    notifyEmail: Boolean(row.notify_email),
    emailAvailable: emailAvailable(),
    telegramLinked: Boolean(row.telegram_chat_id),
    notifyTelegram: Boolean(row.notify_telegram),
    telegramAvailable: telegramAvailable(),
  };
}

const ok = async (req, res) => res.json({ success: true, data: await channelState(req.user.id) });

const emailTaken = async (email, userId) => {
  const [[row]] = await getPool().query("SELECT 1 AS taken FROM users WHERE verified_email = ? AND id <> ?", [email, userId]);
  return Boolean(row);
};
const TAKEN = "Alamat email sudah dipakai akun lain.";

router.get("/", wrap(ok));

router.put(
  "/",
  wrap(async (req, res) => {
    const { notifyEmail, notifyTelegram } = req.body || {};
    // Hanya kanal terverifikasi yang bisa dicentang.
    if (typeof notifyEmail === "boolean") {
      await getPool().execute("UPDATE users SET notify_email = (verified_email IS NOT NULL AND ?) WHERE id = ?", [notifyEmail ? 1 : 0, req.user.id]);
    }
    if (typeof notifyTelegram === "boolean") {
      await getPool().execute("UPDATE users SET notify_telegram = (telegram_chat_id IS NOT NULL AND ?) WHERE id = ?", [notifyTelegram ? 1 : 0, req.user.id]);
    }
    await ok(req, res);
  })
);

router.post(
  "/telegram",
  wrap(async (req, res) => {
    if (!telegramAvailable()) return fail(res, 503, "Telegram belum dikonfigurasi di server.");
    const token = randomBytes(24).toString("base64url");
    await getPool().execute(
      `REPLACE INTO channel_links (user_id, kind, secret_hash, created_at, expires_at)
       VALUES (?, 'telegram', ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
      [req.user.id, hashLinkToken(token), CODE_MINUTES]
    );
    res.json({ success: true, data: { url: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${token}` } });
  })
);

router.delete(
  "/telegram",
  wrap(async (req, res) => {
    await getPool().execute("UPDATE users SET telegram_chat_id = NULL, notify_telegram = 0 WHERE id = ?", [req.user.id]);
    await getPool().execute("DELETE FROM channel_links WHERE user_id = ? AND kind = 'telegram'", [req.user.id]);
    await ok(req, res);
  })
);

router.post(
  "/email",
  wrap(async (req, res) => {
    if (!emailAvailable()) return fail(res, 503, "Pengiriman email belum dikonfigurasi di server.");
    const email = parseEmail(req.body?.email);
    if (!email) return fail(res, 400, "Alamat email tidak valid.");
    if (await emailTaken(email, req.user.id)) return fail(res, 409, TAKEN);
    const [[recent]] = await getPool().query(
      "SELECT 1 AS found FROM channel_links WHERE user_id = ? AND kind = 'email' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? SECOND)",
      [req.user.id, RESEND_SECONDS]
    );
    if (recent) return fail(res, 429, "Tunggu sebentar sebelum meminta kode baru.");

    const code = String(randomInt(1_000_000)).padStart(6, "0");
    await getPool().execute(
      `REPLACE INTO channel_links (user_id, kind, secret_hash, address, created_at, expires_at)
       VALUES (?, 'email', ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
      [req.user.id, hashCode(req.user.id, code), email, CODE_MINUTES]
    );
    try {
      // Dikirim langsung, bukan lewat antrean: kode harus segera sampai dan tidak disimpan sebagai teks.
      await sendEmail({
        to: email,
        subject: "Kode verifikasi Portal Praktikum",
        text: `Kode verifikasi email Anda: ${code}\n\nBerlaku ${CODE_MINUTES} menit. Abaikan bila Anda tidak memintanya.`,
      });
    } catch (err) {
      console.warn("Kode verifikasi gagal dikirim:", err.message);
      await getPool().execute("DELETE FROM channel_links WHERE user_id = ? AND kind = 'email'", [req.user.id]);
      return fail(res, 502, "Email gagal dikirim. Coba lagi.");
    }
    await ok(req, res);
  })
);

router.post(
  "/email/verify",
  wrap(async (req, res) => {
    const pool = getPool();
    // Percobaan dihitung dulu secara atomik agar tebakan paralel tidak melewati batas.
    const [counted] = await pool.execute(
      "UPDATE channel_links SET attempts = attempts + 1 WHERE user_id = ? AND kind = 'email' AND attempts < ? AND expires_at > UTC_TIMESTAMP()",
      [req.user.id, MAX_ATTEMPTS]
    );
    if (!counted.affectedRows) return fail(res, 400, "Kode kedaluwarsa atau terlalu banyak percobaan. Minta kode baru.");
    const [[link]] = await pool.query("SELECT secret_hash, address FROM channel_links WHERE user_id = ? AND kind = 'email'", [req.user.id]);
    if (link.secret_hash !== hashCode(req.user.id, String(req.body?.code ?? "").trim())) return fail(res, 400, "Kode salah.");
    try {
      await pool.execute("UPDATE users SET email = ?, verified_email = ?, notify_email = 1 WHERE id = ?", [link.address, link.address, req.user.id]);
    } catch (err) {
      if (err?.code === "ER_DUP_ENTRY") return fail(res, 409, TAKEN);
      throw err;
    }
    await pool.execute("DELETE FROM channel_links WHERE user_id = ? AND kind = 'email'", [req.user.id]);
    await ok(req, res);
  })
);

export default router;
