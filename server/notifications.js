/**
 * Notifikasi: peristiwa dimasukkan ke antrean (kunci unik mencegah ganda), dikirim di latar belakang
 * lewat kanal webhook (NOTIFY_WEBHOOK_URL). Tanpa kanal, fitur ini tidak mencatat apa pun.
 * Kegagalan di sini tidak pernah menggagalkan aksi utama.
 */
import { filterAssignmentsForStudent } from "./authLogic.js";
import { getPool } from "./db.js";
import { loadAssignments } from "./mysqlRead.js";
import { ensureSettings, prodiForClass } from "./settings.js";

const MAX_ATTEMPTS = 3;
const channel = () => process.env.NOTIFY_WEBHOOK_URL || "";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
async function enqueue({ key, event, recipient, email, subject, body }) {
  if (!email) return;
  await getPool().execute(
    `INSERT IGNORE INTO notifications (dedupe_key, created_at, event, recipient, email, subject, body)
     VALUES (?, UTC_TIMESTAMP(3), ?, ?, ?, ?, ?)`,
    [key, event, recipient, email, subject.slice(0, 255), body]
  );
}

async function studentRecipient(nim) {
  const contact = await getContact(nim);
  return contact.notifyEnabled ? { recipient: nim, email: contact.email } : { recipient: nim, email: "" };
}

/** Jalankan penyusunan notifikasi; galat hanya dicatat. */
async function safely(task) {
  if (!channel()) return;
  try {
    await task();
    wake();
  } catch (err) {
    console.error("Notifikasi gagal disiapkan:", err.message);
  }
}

/** Nilai yang baru divalidasi atau berubah setelah divalidasi. */
export const notifyGraded = (before, after) =>
  safely(async () => {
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
  safely(async () => {
    if (previous.status === "VALIDATED" && previous.finalScore === attempt.finalScore) return;
    await enqueue({
      key: `onsite:${attempt.id}:${Date.parse(attempt.validatedAt) || 0}:${attempt.finalScore}`,
      event: "graded",
      ...(await studentRecipient(attempt.studentNim)),
      subject: `Nilai ${assessment.title} sudah divalidasi`,
      body: `Halo ${attempt.studentName}, nilai asesmen "${assessment.title}" sudah divalidasi. Lihat di halaman Cek Tugas.`,
    });
  });

/** Laporan yang sudah dinilai dikumpulkan ulang: beri tahu asprak/dosen kelas itu. */
export const notifyResubmitted = (graded, assignmentTitle, submittedAt) =>
  safely(async () => {
    const [users] = await getPool().query(
      "SELECT username, email, prodi, assigned_classes FROM users WHERE role IN ('asprak','dosen') AND is_active = 1 AND email IS NOT NULL"
    );
    const list = (v) => (typeof v === "string" ? JSON.parse(v) : v) ?? [];
    for (const s of graded) {
      for (const user of users) {
        const classes = list(user.assigned_classes);
        if (!list(user.prodi).includes(prodiForClass(s.studentClass)) || !(classes.includes("*") || classes.includes(s.studentClass))) continue;
        await enqueue({
          key: `resubmit:${s.id}:${Date.parse(submittedAt)}:${user.username}`,
          event: "resubmitted",
          recipient: user.username,
          email: user.email,
          subject: `Pengumpulan ulang: ${s.studentName} (${s.studentClass})`,
          body: `${s.studentName} (${s.studentNim}) mengumpulkan ulang "${assignmentTitle}" yang sudah dinilai. Perlu ditinjau lagi.`,
        });
      }
    }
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
        email: s.email,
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
      const res = await fetch(channel(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.NOTIFY_WEBHOOK_TOKEN && { Authorization: `Bearer ${process.env.NOTIFY_WEBHOOK_TOKEN}` }),
        },
        body: JSON.stringify({ event: n.event, recipient: n.recipient, to: n.email, subject: n.subject, body: n.body }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Kanal menjawab ${res.status}`);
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
  if (!channel()) return console.log("Notifikasi nonaktif (NOTIFY_WEBHOOK_URL kosong).");
  const tick = () =>
    ensureSettings()
      .then(enqueueDeadlineReminders)
      .catch((err) => console.error("Pengingat deadline:", err.message))
      .finally(wake);
  setInterval(tick, Number(process.env.NOTIFY_POLL_MS) || 60_000).unref();
  tick();
}
