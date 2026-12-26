/**
 * Notifikasi: peristiwa dimasukkan ke antrean (kunci unik mencegah ganda), dikirim di latar belakang
 * lewat email (Brevo) atau Telegram. Tanpa kanal, tidak ada yang dicatat.
 * Kegagalan di sini tidak pernah menggagalkan aksi utama.
 */
import { filterAssignmentsForStudent, isClassAuthorized } from "./authLogic.js";
import { getPool } from "./db.js";
import { mailConfigured, sendEmail } from "./mailer.js";
import { loadAssignments } from "./mysqlRead.js";
import { ensureSettings, prodiForClass } from "./settings.js";
import { telegramConfigured } from "./telegram.js";
import { listChannelStaff } from "./userStore.js";
import {
  createRequest,
  draftChannels,
  draftMessage,
  emailAvailable,
  replyableEmail,
  sendTelegramDraft,
  telegramAvailable,
} from "./validationRequests.js";

const MAX_ATTEMPTS = 3;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Email mahasiswa mati kecuali diminta, agar kuota pengirim dipakai untuk pengelola.
const studentNotices = () => mailConfigured() && process.env.NOTIFY_STUDENTS === "1";

/** null = dikosongkan; undefined = tidak valid. */
export function parseEmail(value) {
  const email = String(value ?? "").trim();
  if (!email) return null;
  return email.length <= 255 && EMAIL.test(email) ? email : undefined;
}

export async function getContact(nim) {
  const [[row]] = await getPool().query("SELECT email, notify_enabled FROM students WHERE nim = ?", [nim]);
  return { email: row?.email ?? "", notifyEnabled: Boolean(row?.notify_enabled) };
}

/** Kontak semua mahasiswa: Map nim -> { email, notifyEnabled }. */
export async function loadContacts() {
  const [rows] = await getPool().query("SELECT nim, email, notify_enabled FROM students");
  return new Map(rows.map((r) => [r.nim, { email: r.email ?? "", notifyEnabled: Boolean(r.notify_enabled) }]));
}

export async function setContact(nim, { email, notifyEnabled }) {
  const sets = [];
  const params = [];
  if (email !== undefined) (sets.push("email = ?"), params.push(email));
  if (notifyEnabled !== undefined) (sets.push("notify_enabled = ?"), params.push(notifyEnabled ? 1 : 0));
  if (sets.length) await getPool().execute(`UPDATE students SET ${sets.join(", ")} WHERE nim = ?`, [...params, nim]);
}

/** Penerima tanpa alamat tidak dimasukkan. */
async function enqueue({ key, event, recipient, channel = "email", address, subject = "", body = "", requestId = null }) {
  if (!address) return;
  await getPool().execute(
    `INSERT IGNORE INTO notifications (dedupe_key, created_at, event, recipient, channel, address, subject, body, validation_request_id)
     VALUES (?, UTC_TIMESTAMP(3), ?, ?, ?, ?, ?, ?, ?)`,
    [key, event, recipient, channel, address, subject.slice(0, 255), body, requestId]
  );
}

async function studentRecipient(nim) {
  const contact = await getContact(nim);
  return { recipient: nim, address: contact.notifyEnabled ? contact.email : "" };
}

/** Jalankan penyusunan notifikasi; galat hanya dicatat. */
async function safely(enabled, task) {
  if (!enabled) return;
  try {
    await task();
    wake();
  } catch (err) {
    console.error("Notifikasi gagal disiapkan:", err.message);
  }
}

/**
 * Draf Nilai siap (atau gagal final): minta Validasi ke pengelola kelasnya.
 * `submissions` = satu Laporan beserta anggota kelompoknya; hanya satu pesan per pengelola.
 */
export const notifyDraft = (submissions) =>
  safely(emailAvailable() || telegramAvailable(), async () => {
    const open = submissions.filter((s) => !s.isValidated && s.aiStatus !== "QUEUED" && s.aiStatus !== "GRADING");
    const target = open.find((s) => s.isGroupLeader) ?? open[0];
    if (!target) return;
    for (const staff of await listChannelStaff()) {
      const channels = draftChannels(staff);
      if (!channels.length || !isClassAuthorized(staff, target.studentClass)) continue;
      const requestId = await createRequest(target, staff.id);
      for (const { channel, address } of channels) {
        await enqueue({ key: `draft:${requestId}:${channel}`, event: "draft", recipient: staff.username, channel, address, requestId });
      }
    }
  });

/** Nilai yang baru divalidasi atau berubah setelah divalidasi. */
export const notifyGraded = (before, after) =>
  safely(studentNotices(), async () => {
    const prior = new Map(before.map((s) => [s.id, s]));
    for (const s of after) {
      const old = prior.get(s.id);
      if (!s.isValidated || (old?.isValidated && old.finalScore === s.finalScore)) continue;
      await enqueue({
        key: `graded:${s.id}:${Date.parse(s.gradedAt) || 0}:${s.finalScore}`,
        event: "graded",
        ...(await studentRecipient(s.studentNim)),
        subject: "Nilai laporan praktikum sudah divalidasi",
        body: `Halo ${s.studentName}, nilai laporan Anda sudah divalidasi. Lihat di halaman Cek Tugas.`,
      });
    }
  });

export const notifyOnsiteGraded = (assessment, previous, attempt) =>
  safely(studentNotices(), async () => {
    if (previous.status === "VALIDATED" && previous.finalScore === attempt.finalScore) return;
    await enqueue({
      key: `onsite:${attempt.id}:${Date.parse(attempt.validatedAt) || 0}:${attempt.finalScore}`,
      event: "graded",
      ...(await studentRecipient(attempt.studentNim)),
      subject: `Nilai ${assessment.title} sudah divalidasi`,
      body: `Halo ${attempt.studentName}, nilai asesmen "${assessment.title}" sudah divalidasi. Lihat di halaman Cek Tugas.`,
    });
  });

/** Pengingat untuk yang belum mengumpulkan menjelang deadline; sekali per mahasiswa per tugas. */
async function enqueueDeadlineReminders() {
  const horizon = Date.now() + (Number(process.env.NOTIFY_REMINDER_HOURS) || 24) * 3600_000;
  const due = (await loadAssignments()).filter((a) => Date.parse(a.deadline) > Date.now() && Date.parse(a.deadline) <= horizon);
  for (const asg of due) {
    const [students] = await getPool().query(
      `SELECT nim, name, class, email FROM students s WHERE email IS NOT NULL AND notify_enabled = 1
       AND NOT EXISTS (SELECT 1 FROM submissions sub WHERE sub.assignment_id = ? AND sub.student_nim = s.nim)`,
      [asg.id]
    );
    for (const s of students) {
      if (filterAssignmentsForStudent([asg], prodiForClass(s.class), s.class).length === 0) continue;
      await enqueue({
        key: `deadline:${asg.id}:${s.nim}`,
        event: "deadline",
        recipient: s.nim,
        address: s.email,
        subject: `Deadline mendekat: ${asg.title}`,
        body: `Halo ${s.name}, "${asg.title}" belum Anda kumpulkan. Deadline ${new Date(asg.deadline).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB.`,
      });
    }
  }
}

/** Kirim satu kelompok; mengembalikan jumlah yang diproses. */
async function deliverPending() {
  const pool = getPool();
  const [rows] = await pool.query(
    "SELECT * FROM notifications WHERE status = 'PENDING' AND (next_at IS NULL OR next_at <= UTC_TIMESTAMP(3)) ORDER BY id LIMIT 20"
  );
  for (const n of rows) {
    try {
      // Pesan Draf Nilai disusun saat dikirim; yang sudah basi (mis. sudah divalidasi) tidak jadi dikirim.
      const message = n.validation_request_id ? await draftMessage(n) : { subject: n.subject, text: n.body };
      if (!message) {
        await pool.execute("UPDATE notifications SET status = 'SKIPPED' WHERE id = ?", [n.id]);
        continue;
      }
      if (n.channel === "telegram") await sendTelegramDraft(n.address, message);
      else await sendEmail({ to: n.address, ...(n.validation_request_id ? replyableEmail(message) : message) });
      await pool.execute("UPDATE notifications SET status = 'SENT', sent_at = UTC_TIMESTAMP(3), attempts = attempts + 1, error = NULL WHERE id = ?", [n.id]);
    } catch (err) {
      const attempts = n.attempts + 1;
      console.warn(`Notifikasi ${n.id} gagal dikirim (percobaan ${attempts}):`, err.message);
      await pool.execute(
        "UPDATE notifications SET status = ?, attempts = ?, error = ?, next_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? MICROSECOND) WHERE id = ?",
        [attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING", attempts, String(err.message).slice(0, 500), (Number(process.env.NOTIFY_RETRY_MS) || 60_000) * 1000, n.id]
      );
    }
  }
  return rows.length;
}

async function drain() {
  while ((await deliverPending()) > 0); // yang gagal dijadwalkan ke depan, jadi putaran ini selesai
}

// ponytail: satu pengirim per proses (at-least-once); banyak instance butuh klaim baris.
let delivering = false;
function wake() {
  if (delivering) return;
  delivering = true;
  drain()
    .catch((err) => console.error("Antrean notifikasi:", err.message))
    .finally(() => (delivering = false));
}

export function startNotifier() {
  if (!mailConfigured() && !telegramConfigured()) return console.log("Notifikasi nonaktif (Brevo dan Telegram belum dikonfigurasi).");
  const tick = () =>
    ensureSettings()
      .then(() => (studentNotices() ? enqueueDeadlineReminders() : null))
      .catch((err) => console.error("Pengingat deadline:", err.message))
      .finally(wake);
  setInterval(tick, Number(process.env.NOTIFY_POLL_MS) || 60_000).unref();
  tick();
}
