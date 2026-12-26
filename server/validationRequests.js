/**
 * Permintaan Validasi yang dikirim ke pengelola lewat kanal luar: token, masa berlaku, dan isi pesan.
 * Token adalah HMAC atas nomor permintaan, jadi database dan backup tidak memuat rahasia yang bisa dipakai.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isClassAuthorized } from "./authLogic.js";
import { getPool } from "./db.js";
import { mailConfigured } from "./mailer.js";
import { loadSubmissionsWhere } from "./mysqlRead.js";
import { findChannelStaff } from "./userStore.js";

const secret = () => process.env.VALIDATION_TOKEN_SECRET || "";
const portalOrigin = () => String(process.env.PORTAL_ORIGIN || "").replace(/\/+$/, "");
/** Pesan memuat tautan bertoken, jadi tanpa rahasia dan alamat portal tidak ada yang dikirim. */
const linksConfigured = () => Boolean(secret() && portalOrigin());

export const emailAvailable = () => mailConfigured() && linksConfigured();

/** Kanal yang dipilih pengelola dan siap dipakai: [{ channel, address }]. */
export function draftChannels(staff) {
  return emailAvailable() && staff.notifyEmail && staff.verifiedEmail ? [{ channel: "email", address: staff.verifiedEmail }] : [];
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
  const [[resubmit]] = s.isResubmission
    ? await getPool().query("SELECT old_value FROM grade_audit_log WHERE target_id = ? AND action = 'resubmit' ORDER BY id DESC LIMIT 1", [s.id])
    : [[]];
  const prior = typeof resubmit?.old_value === "string" ? JSON.parse(resubmit.old_value) : resubmit?.old_value;
  const title = assignment?.title ?? s.assignmentId;
  const lines = [
    `Draf Nilai menunggu Validasi${s.isResubmission ? " (Pengumpulan ulang)" : ""}`,
    "",
    `Tugas      : ${title}`,
    `Mahasiswa  : ${s.studentName} (${s.studentNim}), ${s.studentClass}`,
    s.groupMembers && `Kelompok   : ${s.groupMembers.map((m) => `${m.name} (${m.nim})`).join(", ")}`,
    s.isLate && `Terlambat  : ${s.daysLate} hari (potongan ${s.penaltyPoints} poin, sudah masuk Draf Nilai)`,
    `Draf Nilai : ${s.draftScore ?? `belum ada (${s.aiError || "gagal dinilai otomatis"})`}`,
    prior?.isValidated && prior.finalScore !== null && `Nilai sebelumnya: ${prior.finalScore}`,
    s.isAiIndicated && `Indikasi AI: ${s.aiIndicatedReason || "perlu ditinjau"}`,
    "",
    s.draftScore !== null && s.feedback && `Feedback:\n${excerpt(s.feedback, 1500)}\n`,
    `Laporan  : ${portalOrigin()}/api/validation/${requestToken(request.id)}/file`,
    `Dashboard: ${portalOrigin()}`,
  ];
  return {
    subject: `[Validasi${s.isResubmission ? " ulang" : ""}] ${s.studentName} (${s.studentClass}): ${title}`,
    text: lines.filter((line) => typeof line === "string").join("\n"),
  };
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
