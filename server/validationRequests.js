/**
 * Permintaan Validasi yang dikirim ke pengelola lewat kanal luar: token, masa berlaku, dan isi pesan.
 * Token adalah HMAC atas nomor permintaan, jadi database dan backup tidak memuat rahasia yang bisa dipakai.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isClassAuthorized } from "./authLogic.js";
import { getPool } from "./db.js";
import { mailConfigured } from "./mailer.js";
import { loadSubmissionsWhere } from "./mysqlRead.js";
import { callTelegram, telegramConfigured } from "./telegram.js";
import { findChannelStaff } from "./userStore.js";

const secret = () => process.env.VALIDATION_TOKEN_SECRET || "";
const portalOrigin = () => String(process.env.PORTAL_ORIGIN || "").replace(/\/+$/, "");
/** Pesan memuat tautan bertoken, jadi tanpa rahasia dan alamat portal tidak ada yang dikirim. */
const linksConfigured = () => Boolean(secret() && portalOrigin());

export const emailAvailable = () => mailConfigured() && linksConfigured();
export const telegramAvailable = () => telegramConfigured() && linksConfigured();

/** Kanal yang dipilih pengelola dan siap dipakai: [{ channel, address }]. */
export function draftChannels(staff) {
  return [
    emailAvailable() && staff.notifyEmail && staff.verifiedEmail && { channel: "email", address: staff.verifiedEmail },
    telegramAvailable() && staff.notifyTelegram && staff.telegramChatId && { channel: "telegram", address: staff.telegramChatId },
  ].filter(Boolean);
}

/** Berubah bila berkas atau Draf Nilai berubah, sehingga pesan lama tidak lagi berlaku. */
export const draftVersion = (s) =>
  createHash("sha256")
    .update(JSON.stringify([s.filePath, s.aiStatus ?? null, s.draftScore ?? null, s.feedback ?? ""]))
    .digest("hex");

const mac = (id) => createHmac("sha256", secret()).update(String(id)).digest("hex").slice(0, 32);
// Hex, bukan base64: token juga dipakai di bagian lokal alamat balasan, yang bisa dikecilkan huruf oleh klien email.
export const requestToken = (id) => `${id}.${mac(id)}`;

/** Nomor permintaan bila token asli, selain itu null. */
export function requestIdFromToken(token) {
  const match = /^(\d{1,20})\.([0-9a-f]{32})$/.exec(String(token).toLowerCase());
  if (!match || !secret()) return null;
  return timingSafeEqual(Buffer.from(match[2]), Buffer.from(mac(match[1]))) ? match[1] : null;
}

export async function createRequest(submission, userId) {
  const [result] = await getPool().execute(
    `INSERT INTO validation_requests (submission_id, user_id, version, file_path, created_at)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [submission.id, userId, draftVersion(submission), submission.filePath]
  );
  return result.insertId;
}

/**
 * Permintaan beserta pengelola dan Laporannya. Status akun dan kelas diperiksa setiap kali:
 * null bila pengelola tidak lagi berwenang atau datanya sudah tidak ada.
 */
export async function loadRequest(id) {
  const [[request]] = await getPool().query("SELECT * FROM validation_requests WHERE id = ?", [id]);
  if (!request) return null;
  const staff = await findChannelStaff(request.user_id);
  const [submission] = await loadSubmissionsWhere({ id: request.submission_id });
  if (!staff || !submission || !isClassAuthorized(staff, submission.studentClass)) return null;
  return { request, staff, submission };
}

/** Tautan laporan berlaku sampai Laporan divalidasi atau berkasnya diganti. */
export async function openReportLink(token) {
  const id = requestIdFromToken(token);
  const found = id && (await loadRequest(id));
  if (!found || found.submission.isValidated || found.submission.filePath !== found.request.file_path) return null;
  return found;
}

const excerpt = (text, max) => (text.length > max ? `${text.slice(0, max)}...` : text);

async function composeDraft({ request, submission: s }) {
  const [[assignment]] = await getPool().query("SELECT title FROM assignments WHERE id = ?", [s.assignmentId]);
  // Pengumpulan ulang terakhir atas nilai yang sudah divalidasi; yang sesudahnya (belum dinilai) dilewati.
  const [[resubmit]] = s.isResubmission
    ? await getPool().query(
        `SELECT JSON_EXTRACT(old_value, '$.finalScore') AS score FROM grade_audit_log
         WHERE target_id = ? AND action = 'resubmit' AND JSON_UNQUOTE(JSON_EXTRACT(old_value, '$.isValidated')) = 'true'
         ORDER BY id DESC LIMIT 1`,
        [s.id]
      )
    : [[]];
  const title = assignment?.title ?? s.assignmentId;
  const lines = [
    `Draf Nilai menunggu Validasi${s.isResubmission ? " (Pengumpulan ulang)" : ""}`,
    "",
    `Tugas      : ${title}`,
    `Mahasiswa  : ${s.studentName} (${s.studentNim}), ${s.studentClass}`,
    s.groupMembers && `Kelompok   : ${s.groupMembers.map((m) => `${m.name} (${m.nim})`).join(", ")}`,
    s.isLate && `Terlambat  : ${s.daysLate} hari (potongan ${s.penaltyPoints} poin, sudah masuk Draf Nilai)`,
    `Draf Nilai : ${s.draftScore ?? `belum ada (${s.aiError || "gagal dinilai otomatis"})`}`,
    resubmit && `Nilai sebelumnya: ${Number(resubmit.score)}`,
    s.isAiIndicated && `Indikasi AI: ${s.aiIndicatedReason || "perlu ditinjau"}`,
    "",
    s.draftScore !== null && s.feedback && `Feedback:\n${excerpt(s.feedback, 1500)}\n`,
    `Laporan  : ${portalOrigin()}/api/validation/${requestToken(request.id)}/file`,
    `Dashboard: ${portalOrigin()}`,
  ];
  return {
    subject: `[Validasi${s.isResubmission ? " ulang" : ""}] ${s.studentName} (${s.studentClass}): ${title}`,
    text: lines.filter((line) => typeof line === "string").join("\n"),
    requestId: request.id,
    canApprove: s.draftScore !== null,
  };
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Email yang bisa dibalas: alamat balasan memuat token permintaan, petunjuk di atas, lalu garis batas
 * agar kutipan mudah dibuang. Versi HTML menambah tombol yang membuka draf balasan berisi perintahnya.
 * Tanpa jalur masuk yang terkonfigurasi, pesan dikirim apa adanya.
 */
export function replyableEmail({ subject, text, requestId, canApprove }) {
  const [local, domain] = String(process.env.MAIL_REPLY_TO || "").split("@");
  if (!domain || !process.env.EMAIL_WEBHOOK_SECRET) return { subject, text };
  const marker = "=== Balas di atas garis ini ===";
  const help = [
    marker,
    "Validasi dengan membalas email ini, baris pertama salah satu dari:",
    canApprove && "SETUJU / ACC   (salah satu, memakai Draf Nilai)",
    "NILAI: 85      (ubah nilai; baris berikutnya menjadi catatan untuk mahasiswa)",
    "",
  ].filter((line) => typeof line === "string");
  const replyTo = `${local}+${requestToken(requestId)}@${domain}`;
  const button = (label, body) =>
    `<a href="mailto:${replyTo}?subject=${encodeURIComponent(`Re: ${subject}`)}&amp;body=${encodeURIComponent(body)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border-radius:8px;background:#8b0f2e;color:#fff;text-decoration:none;font-weight:bold">${label}</a>`;
  const block = (lines) =>
    `<div style="white-space:pre-wrap">${escapeHtml(lines).replace(/https?:\/\/\S+/g, '<a href="$&">$&</a>')}</div>`;
  const html = [
    block(help.join("\n")),
    canApprove && button("SETUJU / ACC", "SETUJU"),
    button("UBAH NILAI", "NILAI: "),
    block(`\n${text}`),
  ];
  return { subject, replyTo, text: [...help, text].join("\n"), html: html.filter(Boolean).join("") };
}

export async function sendTelegramDraft(chatId, { text, requestId, canApprove }) {
  const buttons = [
    canApprove && { text: "Setujui Draf Nilai", callback_data: `ok:${requestId}` },
    { text: "Ubah Nilai", callback_data: `edit:${requestId}` },
  ].filter(Boolean);
  const sent = await callTelegram("sendMessage", {
    chat_id: chatId,
    text: excerpt(text, 4000),
    // Pratinjau tautan akan mengambil berkas laporan lewat server Telegram.
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [buttons] },
  });
  await getPool().execute("UPDATE validation_requests SET telegram_chat_id = ?, telegram_message_id = ? WHERE id = ?", [chatId, sent.message_id, requestId]);
}

/** Permintaan yang diwakili pesan bot (pesan draf atau permintaan nilai) di chat ini, bila masih milik chat itu. */
export async function findTelegramRequest(chatId, messageId) {
  const [[row]] = await getPool().query(
    "SELECT id FROM validation_requests WHERE telegram_chat_id = ? AND (telegram_message_id = ? OR telegram_prompt_id = ?)",
    [chatId, messageId, messageId]
  );
  const found = row && (await loadRequest(row.id));
  return found?.staff.telegramChatId === chatId ? found : null;
}

/** Hapus tombol pada semua pesan Telegram untuk Laporan yang sudah divalidasi. Galat hanya dicatat. */
export async function closeTelegramRequests(submissionIds) {
  if (!submissionIds.length || !telegramConfigured()) return;
  try {
    const [rows] = await getPool().query(
      "SELECT telegram_chat_id, telegram_message_id FROM validation_requests WHERE submission_id IN (?) AND telegram_message_id IS NOT NULL",
      [submissionIds]
    );
    for (const row of rows) {
      await callTelegram("editMessageReplyMarkup", { chat_id: row.telegram_chat_id, message_id: row.telegram_message_id }).catch((err) =>
        console.warn(err.message)
      );
    }
  } catch (err) {
    console.warn("Tombol Telegram tidak dibersihkan:", err.message);
  }
}

/** Isi pesan untuk satu baris antrean, atau null bila permintaannya sudah basi. */
export async function draftMessage(row) {
  const found = await loadRequest(row.validation_request_id);
  if (!found) return null;
  const { request, staff, submission } = found;
  if (submission.isValidated || draftVersion(submission) !== request.version) return null;
  if (!draftChannels(staff).some((c) => c.channel === row.channel && c.address === row.address)) return null;
  return composeDraft(found);
}
