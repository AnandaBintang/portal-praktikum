/**
 * Penulisan baris mahasiswa dan tugas: insert/update/delete per baris (transaksi untuk operasi
 * majemuk), bukan menulis ulang seluruh tabel. MySQL adalah satu-satunya sumber.
 * ID tugas baru acak dan tidak pernah dipakai ulang; penghapusan baris yang masih dirujuk
 * ditolak 409 supaya respons selalu sesuai keadaan tersimpan.
 */
import { auditSubmissions, SYSTEM } from "./gradeAudit.js";
import { notifyGraded } from "./notifications.js";
import { closeTelegramRequests } from "./validationRequests.js";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getPool } from "./db.js";
import { upsertQuizBonus, upsertSubmission } from "./rowWriters.js";

const ER_ROW_IS_REFERENCED = 1451;

const conflict = (message) => Object.assign(new Error(message), { status: 409 });

const toSqlDate = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace("T", " ");
};

async function inTransaction(work) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Setelah perubahan tersimpan. Tombol Telegram ditutup untuk Laporan yang baru tervalidasi lewat jalur apa pun
 * (kanal mana pun atau bonus quiz); tidak ditunggu karena kanal tetap menolak Validasi kedua.
 */
async function afterGradesSaved(before, after) {
  const wasValidated = new Set(before.filter((s) => s.isValidated).map((s) => s.id));
  void closeTelegramRequests(after.filter((s) => s.isValidated && !wasValidated.has(s.id)).map((s) => s.id));
  await notifyGraded(before, after);
}

const isDuplicate = (err) => err?.code === "ER_DUP_ENTRY";
const isReferenced = (err) => err?.errno === ER_ROW_IS_REFERENCED;

// ── Mahasiswa ──

/** false bila NIM sudah ada. */
export async function insertStudent({ nim, name, class: cls }) {
  try {
    await getPool().execute("INSERT INTO students (nim, name, class) VALUES (?, ?, ?)", [nim, name, cls]);
    return true;
  } catch (err) {
    if (isDuplicate(err)) return false;
    throw err;
  }
}

/** Satu transaksi: semua masuk atau tidak ada. NIM yang sudah ada dilewati; mengembalikan jumlah yang ditambahkan. */
export function insertStudentsIfAbsent(rows) {
  return inTransaction(async (conn) => {
    let added = 0;
    for (const { nim, name, class: cls } of rows) {
      try {
        const [res] = await conn.execute(
          "INSERT INTO students (nim, name, class) SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM students WHERE nim = ?)",
          [nim, name, cls, nim]
        );
        added += res.affectedRows;
      } catch (err) {
        // Permintaan lain menyisipkan NIM yang sama di antara pemeriksaan dan insert: anggap sudah ada.
        if (!isDuplicate(err)) throw err;
      }
    }
    return added;
  });
}

export async function updateStudent(nim, { name, class: cls }) {
  const [res] = await getPool().execute("UPDATE students SET name = ?, class = ? WHERE nim = ?", [name, cls, nim]);
  return res.affectedRows > 0;
}

export async function deleteStudent(nim) {
  const message =
    "Mahasiswa masih memiliki data pengumpulan, percobaan asesmen, atau bonus quiz sehingga tidak dapat dihapus.";
  const [[entry]] = await getPool().query("SELECT COUNT(*) AS n FROM quiz_bonus_entries WHERE student_nim = ?", [nim]);
  if (Number(entry.n) > 0) throw conflict(message);
  try {
    const [res] = await getPool().execute("DELETE FROM students WHERE nim = ?", [nim]);
    return res.affectedRows > 0;
  } catch (err) {
    if (isReferenced(err)) throw conflict(message);
    throw err;
  }
}

// ── Tugas ──

const assignmentParams = (a) => [
  a.week,
  a.title,
  a.course,
  a.prodi,
  JSON.stringify(a.targetClasses ?? []),
  a.description ?? "",
  toSqlDate(a.deadline),
  a.attachmentUrl ?? "",
  a.isGroupTask ? 1 : 0,
];

/** Menyisipkan tugas dengan ID baru (asg-<acak>); mengembalikan tugas lengkap dengan id dan createdAt. */
export async function insertAssignment(a) {
  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = `asg-${randomBytes(5).toString("hex")}`;
    try {
      await getPool().execute(
        `INSERT INTO assignments (week, title, course, prodi, target_classes, description, deadline, attachment_url, is_group_task, id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...assignmentParams(a), id, toSqlDate(createdAt)]
      );
      return { ...a, id, createdAt };
    } catch (err) {
      if (!isDuplicate(err)) throw err;
    }
  }
  throw new Error("Gagal membuat ID tugas yang unik.");
}

export async function updateAssignment(a) {
  const [res] = await getPool().execute(
    `UPDATE assignments SET week = ?, title = ?, course = ?, prodi = ?, target_classes = ?, description = ?,
       deadline = ?, attachment_url = ?, is_group_task = ? WHERE id = ?`,
    [...assignmentParams(a), a.id]
  );
  return res.affectedRows > 0;
}

export async function deleteAssignment(id) {
  const message = "Tugas masih memiliki pengumpulan atau bonus quiz sehingga tidak dapat dihapus.";
  const [[quiz]] = await getPool().query("SELECT COUNT(*) AS n FROM quiz_bonus WHERE assignment_id = ?", [id]);
  if (Number(quiz.n) > 0) throw conflict(message);
  try {
    const [res] = await getPool().execute("DELETE FROM assignments WHERE id = ?", [id]);
    return res.affectedRows > 0;
  } catch (err) {
    if (isReferenced(err)) throw conflict(message);
    throw err;
  }
}

// ── Submission dan quiz bonus ──

/** Hanya baris yang berubah/baru di-upsert dan baris yang hilang dihapus, dalam satu transaksi. */
export async function saveSubmissionChanges(before, after, audit = SYSTEM) {
  const prior = new Map(before.map((s) => [s.id, s]));
  const upserts = after.filter((s) => !isDeepStrictEqual(prior.get(s.id), s));
  const keep = new Set(after.map((s) => s.id));
  const removed = before.filter((s) => !keep.has(s.id)).map((s) => s.id);
  if (upserts.length === 0 && removed.length === 0) return;
  await inTransaction(async (conn) => {
    for (const s of upserts) await upsertSubmission(conn, s);
    for (const id of removed) await conn.execute("DELETE FROM submissions WHERE id = ?", [id]);
    await auditSubmissions(conn, audit, before, after);
  });
  await afterGradesSaved(before, after);
}

/** Catatan bonus dan penyesuaian submission kelasnya: semua atau tidak sama sekali. */
export async function saveQuizBonusWithSubmissions(record, before, after, audit = SYSTEM) {
  const prior = new Map(before.map((s) => [s.id, s]));
  const upserts = after.filter((s) => !isDeepStrictEqual(prior.get(s.id), s));
  const keep = new Set(after.map((s) => s.id));
  const removed = before.filter((s) => !keep.has(s.id)).map((s) => s.id);
  await inTransaction(async (conn) => {
    await upsertQuizBonus(conn, record);
    for (const s of upserts) await upsertSubmission(conn, s);
    for (const id of removed) await conn.execute("DELETE FROM submissions WHERE id = ?", [id]);
    await auditSubmissions(conn, audit, before, after);
  });
  await afterGradesSaved(before, after);
}

/** Berapa submission yang masih menunjuk berkas ini (berkas kelompok dipakai bersama). */
export async function countSubmissionsUsingFile(filePath) {
  const [[row]] = await getPool().query("SELECT COUNT(*) AS n FROM submissions WHERE file_path = ?", [filePath]);
  return Number(row.n);
}
