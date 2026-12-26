import "./server/env.js";
import express from "express";
import compression from "compression";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import multer from "multer";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import { calculateLatePenalty, clearLatePenalty, findQuizReward, withQuizBonusApplied, reconcileQuizBonusSubmissions, validateQuizBonusInput, validateGroupMembers, isAllowedSubmissionFile } from "./server/gradingLogic.js";
import { warnIfPdfExtractionUnavailable } from "./server/pdfExtractor.js";
import { generateAssignmentDetailsFromFile } from "./server/aiService.js";
import { enqueueGrading, startGradingWorker } from "./server/aiGrading.js";
import { countStudentsByClass, countSubmissions, loadMonitoringPage } from "./server/monitoring.js";
import { canManageAssignment, filterAssignmentsForStudent, filterByAuthorizedClass, filterAssignmentsForUser, isClassAuthorized, isProdiAuthorized } from "./server/authLogic.js";
import authRouter from "./server/authRoutes.js";
import userRouter from "./server/userRoutes.js";
import { ensureSettings, getSettings, parseSettings, prodiClasses, saveSettings } from "./server/settings.js";
import { listAudit } from "./server/gradeAudit.js";
import { createArchive } from "./server/backup.js";
import { adminDbConfig } from "./server/migrate.js";
import { listSimilarity } from "./server/similarity.js";
import { exclusive } from "./server/submissionLock.js";
import { getContact, loadContacts, notifyResubmitted, parseEmail, setContact, startNotifier } from "./server/notifications.js";
import { corsMiddleware, securityHeaders } from "./server/security.js";
import { loadOptionalManager, requireManager } from "./server/sessions.js";
import {
  authenticateStudent,
  NIM_FORMAT,
  findStudent,
  generatePin,
  nimsWithPin,
  setStudentPin,
  setStudentPinIfUnset,
  studentsWithoutPin,
  validateNewPin,
} from "./server/studentPins.js";
import * as repo from "./server/repo.js";
import { lockLegacyPasswords } from "./server/userStore.js";
import { loadAssignments, loadQuizBonus, loadStudents, loadSubmissions, loadSubmissionsWhere } from "./server/mysqlRead.js";
import { buildStudentCheck, prodiForClass } from "./server/studentCheck.js";
import { csvCell, plainCell } from "./server/csv.js";
import { buildModulTable, toCsv, toXlsx, writePdf } from "./server/modulExport.js";
import { isStudentEligible } from "./server/onsiteLogic.js";
import { extOf, hasExpectedSignature, MIME_BY_EXT, QUESTION_EXTS, randomUploadName, storedFileName, SUBMISSION_EXTS } from "./server/uploads.js";
import * as onsiteStore from "./server/onsiteStore.js";
import onsiteRouter from "./server/onsiteRoutes.js";
import { attachOnsiteTerminal } from "./server/onsiteTerminal.js";
import { runnerConfigProblem, runnerSelfCheck } from "./server/onsiteRunner.js";
import { connect as connectAdmin, migrationStatus } from "./server/migrate.js";
import { requestId, wrapAsyncRoutes, errorHandler } from "./server/http.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
const PORT = process.env.PORT || 5230;

wrapAsyncRoutes(app);
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  // "true"/"false" -> boolean, "1" -> jumlah hop, selain itu daftar IP/subnet Express.
  app.set("trust proxy", v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v);
}

/** 403 untuk operasi di luar kelas/prodi pengguna. */
/** Kelas bawaan untuk mahasiswa baru: kelas pertama di prodi pertama pengguna. */
const defaultClassFor = (user) => prodiClasses(user.prodi?.[0] ?? "informatika")[0] ?? "";

const forbidScope = (res, what) =>
  res.status(403).json({ success: false, message: `Anda tidak berwenang ${what}.` });

/** Sama seperti forbidScope, untuk route unggah: berkas yang sudah tersimpan dibuang. */
function forbidUpload(req, res, what) {
  if (req.file) fs.unlink(req.file.path, () => {});
  return forbidScope(res, what);
}

/** targetClasses dari body (array, JSON string, atau daftar dipisah koma); fallback bila tidak dikirim. */
function parseTargetClasses(raw, fallback) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [raw];
  } catch {
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
}

// Middleware
app.use(requestId);
app.use(compression());
app.disable("x-powered-by");
app.use(securityHeaders);
app.use(corsMiddleware());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// Storage Directories
const UPLOADS_DIR = path.join(__dirname, "uploads");
const QUESTIONS_DIR = path.join(UPLOADS_DIR, "questions");
const SUBMISSIONS_DIR = path.join(UPLOADS_DIR, "submissions");

[UPLOADS_DIR, QUESTIONS_DIR, SUBMISSIONS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Unggahan sengaja tidak disajikan statis: unduhan lewat route berotorisasi (lihat /file dan /attachment).

// Serve public directory (templates, static assets)
const PUBLIC_DIR = path.join(__dirname, "public");
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

// Configure Multer for File Uploads
const questionStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, QUESTIONS_DIR),
  filename: (_req, file, cb) => cb(null, randomUploadName("soal", file.originalname)),
});

const submissionStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, SUBMISSIONS_DIR),
  filename: (_req, file, cb) => cb(null, randomUploadName("lap", file.originalname)),
});

const uploadQuestion = multer({
  storage: questionStorage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (_req, file, cb) => {
    if (QUESTION_EXTS.has(extOf(file.originalname))) cb(null, true);
    else cb(Object.assign(new Error("Lampiran soal harus berupa PDF atau gambar (PNG, JPG, GIF, WebP)!"), { status: 400 }));
  },
});

/** Setelah multer: isi berkas harus cocok dengan ekstensinya (signature), kalau tidak dibuang dengan 400. */
const verifyUploadContent = (message) => async (req, res, next) => {
  if (req.file && !(await hasExpectedSignature(req.file.path, extOf(req.file.originalname)))) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ success: false, message });
  }
  next();
};
const verifySubmissionContent = verifyUploadContent("Isi berkas tidak sesuai formatnya. Unggah PDF atau ZIP yang valid!");
const verifyQuestionContent = verifyUploadContent("Isi lampiran tidak sesuai formatnya. Unggah PDF atau gambar yang valid!");

/** Kirim berkas dari folder unggahan; path di database hanya dipakai sebagai nama (tak bisa keluar folder). */
function sendStoredFile(res, dir, storedPath, downloadName) {
  const name = storedFileName(storedPath);
  const full = name && path.join(dir, name);
  if (!full || !fs.existsSync(full)) {
    return res.status(404).json({ success: false, message: "Berkas tidak ditemukan." });
  }
  const ext = extOf(name);
  res.setHeader("Content-Type", MIME_BY_EXT[ext] || "application/octet-stream");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", `${ext === ".zip" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(downloadName || name)}`);
  return res.sendFile(full);
}

/** Respons ke klien memuat rute unduhan, bukan path di disk. */
const presentAssignment = (a) => (a?.attachmentUrl ? { ...a, attachmentUrl: `/api/assignments/${a.id}/attachment` } : a);
const presentSubmission = (s) => (s?.filePath ? { ...s, filePath: `/api/submissions/${s.id}/file` } : s);

const uploadSubmission = multer({
  storage: submissionStorage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB limit
  fileFilter: (_req, file, cb) => {
    if (isAllowedSubmissionFile(file)) cb(null, true);
    else cb(Object.assign(new Error("Format berkas harus berupa PDF atau ZIP!"), { status: 400 }));
  },
});

// ── ASESMEN ONSITE ──
app.use("/api/onsite", onsiteRouter);

// Health menyertakan status MySQL agar ketahuan kalau mirror putus
app.get("/api/health", (_req, res) => {
  import("./server/db.js").then(({ dbPing }) =>
    dbPing()
      .then((mysqlOk) => res.json({ status: "ok", mysql: mysqlOk ? "up" : "down", timestamp: new Date().toISOString() }))
      .catch(() => res.json({ status: "ok", mysql: "down", timestamp: new Date().toISOString() }))
  );
});

// ── AUTH ENDPOINTS ──
// Pemetaan kelas dibutuhkan hampir semua route; bila database belum siap, route itu sendiri yang melaporkan galatnya.
app.use("/api", (_req, _res, next) => {
  ensureSettings()
    .catch((err) => console.error("Pengaturan tidak termuat:", err.message))
    .then(() => next());
});
app.get("/api/settings", (_req, res) => res.json({ success: true, data: getSettings() }));
app.put("/api/settings", requireManager, async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Hanya Admin yang dapat mengubah pengaturan." });
  const next = parseSettings(req.body);
  if (next.problem) return res.status(400).json({ success: false, message: next.problem });
  const orphaned = await saveSettings(next);
  if (orphaned.length) {
    return res.status(409).json({ success: false, message: `Kelas ${orphaned.join(", ")} masih dipakai mahasiswa, tugas, asesmen, atau akun staf, sehingga tidak dapat dihapus.` });
  }
  res.json({ success: true, data: getSettings() });
});

app.use("/api/auth", authRouter);
app.use("/api/users", userRouter);
// Arsip semester: seluruh tabel dan berkas unggahan dalam satu unduhan.
app.post("/api/archive", requireManager, async (req, res, next) => {
  if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Hanya Admin yang dapat membuat arsip." });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "portal-unduh-"));
  const cleanup = () => fs.rmSync(work, { recursive: true, force: true });
  try {
    const semester = getSettings().semester.replace(/[^A-Za-z0-9]+/g, "-") || "semester";
    const outFile = path.join(work, `arsip-${semester}-${today()}.tar`);
    await createArchive({ outFile, dbConfig: adminDbConfig({ ...process.env, DB_ADMIN_USER: "", DB_ADMIN_PASSWORD: "" }), uploadsDir: UPLOADS_DIR }); // server hanya memakai DB_*
    res.download(outFile, cleanup);
  } catch (err) {
    cleanup();
    next(err);
  }
});

// Hanya baca: log audit tidak punya route ubah atau hapus.
app.get("/api/audit", requireManager, async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Hanya Admin yang dapat melihat log audit." });
  res.json({ success: true, data: await listAudit(req.query) });
});

// ── HEALTH CHECK ── (didefinisikan di atas, sudah termasuk status mysql)

// ── TEMPLATES DOWNLOAD ENDPOINT ──
app.get("/api/templates/basis-data", (_req, res) => {
  const filePath = path.join(__dirname, "public", "templates", "Template_Laporan_Praktikum_Basis_Data_2026.docx");
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Berkas template tidak ditemukan" });
  }
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="Template_Laporan_Praktikum_Basis_Data_2026.docx"'
  );
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  return res.sendFile(filePath);
});

app.get(["/api/templates/informatika", "/api/templates/alpro"], (_req, res) => {
  const filePath = path.join(__dirname, "public", "templates", "Template_Laporan_Praktikum_Alpro_Informatika_2026.docx");
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Berkas template tidak ditemukan" });
  }
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="Template_Laporan_Praktikum_Alpro_Informatika_2026.docx"'
  );
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
  return res.sendFile(filePath);
});

// ── QUIZ BONUS (peringkat Quizizz mingguan per kelas) ──
app.get("/api/quiz-bonus", requireManager, async (req, res) => {
  const { assignmentId, class: studentClass } = req.query;
  let records = filterByAuthorizedClass(req.user, await loadQuizBonus(), (r) => r.studentClass);
  if (assignmentId) records = records.filter((r) => r.assignmentId === assignmentId);
  if (studentClass) records = records.filter((r) => r.studentClass === studentClass);
  res.json({ success: true, data: records });
});

app.post("/api/quiz-bonus", requireManager, exclusive(async (req, res) => {
  const { assignmentId, studentClass, entries } = req.body || {};
  if (!isClassAuthorized(req.user, studentClass)) return forbidScope(res, "mengisi Quiz Bonus kelas ini");

  const assignments = await loadAssignments();
  const asg = assignments.find((a) => a.id === assignmentId);
  if (!asg) {
    return res.status(404).json({ success: false, message: "Tugas pekanan tidak ditemukan!" });
  }
  // Tugas harus dalam prodi pengguna dan berlaku untuk kelas tersebut ("*" = semua kelas prodinya).
  const covers = !Array.isArray(asg.targetClasses) || asg.targetClasses.includes("*") || asg.targetClasses.includes(studentClass);
  if (!isProdiAuthorized(req.user, asg.prodi) || !covers) return forbidScope(res, "mengisi Quiz Bonus untuk tugas ini");

  const students = await loadStudents();
  const check = validateQuizBonusInput(
    { assignmentId, studentClass, entries },
    students
  );
  if (!check.ok) {
    return res.status(400).json({ success: false, message: check.message });
  }

  const now = new Date().toISOString();
  const quizBy = req.user.name || "Pengajar";
  const normalizedEntries = check.entries;

  const [existing] = await loadQuizBonus({ assignmentId, studentClass });
  const record = {
    id: existing?.id || `qb-${randomBytes(6).toString("hex")}`,
    assignmentId,
    week: asg.week,
    studentClass,
    prodi: asg.prodi || "informatika",
    entries: normalizedEntries,
    createdBy: quizBy,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  // Catatan bonus dan penyesuaian nilai kelas itu disimpan dalam satu transaksi, hanya baris yang berubah.
  const before = await loadSubmissionsWhere({ assignmentId, studentClass });
  const submissions = reconcileQuizBonusSubmissions(before, assignmentId, studentClass, record, students, now);
  await repo.saveQuizBonusWithSubmissions(record, before, submissions, { actor: req.user, action: "quiz_bonus" });
  const skipped = normalizedEntries
    .filter(
      (entry) =>
        entry.behavior === "points" &&
        !submissions.some(
          (s) => s.assignmentId === assignmentId && s.studentClass === studentClass && s.studentNim === entry.nim
        )
    )
    .map((entry) => entry.nim);
  res.json({
    success: true,
    data: record,
    applied: { entries: normalizedEntries },
    skipped,
  });
}));

// ── ASSIGNMENTS CRUD ──
// Daftar tugas publik (dipakai form mahasiswa). Angka pengumpulan/penilaian/mahasiswa
// hanya untuk pengelola, dan hanya dari kelas yang berwenang bagi pengelola itu.
app.get("/api/assignments", loadOptionalManager, async (req, res) => {
  let assignments = await loadAssignments();
  const manager = req.manager;

  const { prodi, class: studentClass } = req.query;
  if (prodi || studentClass) {
    assignments = filterAssignmentsForStudent(assignments, prodi, studentClass);
  }

  if (!manager) return res.json({ success: true, data: assignments.map(presentAssignment) });

  // Statistik dihitung di database agar biayanya tidak tumbuh bersama jumlah pengumpulan yang dikirim.
  const submissionCounts = filterByAuthorizedClass(manager, await countSubmissions(), (r) => r.studentClass);
  const classCounts = Object.entries(await countStudentsByClass()).filter(([cls]) => isClassAuthorized(manager, cls));
  const enriched = assignments.map((asg) => {
    const counts = submissionCounts.filter((r) => r.assignmentId === asg.id);

    // Count eligible students based on targetClasses or prodi
    let eligible = () => true;
    if (asg.targetClasses && Array.isArray(asg.targetClasses) && !asg.targetClasses.includes("*")) {
      eligible = (cls) => asg.targetClasses.includes(cls);
    } else if (asg.prodi) {
      eligible = (cls) => prodiClasses(asg.prodi).includes(cls);
    }

    return {
      ...presentAssignment(asg),
      totalSubmitted: counts.reduce((sum, r) => sum + r.total, 0),
      totalGraded: counts.reduce((sum, r) => sum + r.graded, 0),
      totalStudents: classCounts.reduce((sum, [cls, n]) => sum + (eligible(cls) ? n : 0), 0),
    };
  });

  res.json({ success: true, data: enriched });
});

// Sinyal kemiripan: hanya pasangan yang kedua pihaknya berada di kelas wewenang pengguna.
app.get("/api/assignments/:id/similarity", requireManager, async (req, res) => {
  const asg = (await loadAssignments()).find((a) => a.id === req.params.id);
  if (!asg) return res.status(404).json({ success: false, message: "Tugas pekanan tidak ditemukan!" });
  if (!isProdiAuthorized(req.user, asg.prodi)) return forbidScope(res, "melihat kemiripan tugas ini");
  const pairs = (await listSimilarity(asg.id)).filter((p) => p.sides.flat().every((s) => isClassAuthorized(req.user, s.studentClass)));
  res.json({ success: true, data: pairs });
});

app.get("/api/assignments/:id", async (req, res) => {
  const assignments = await loadAssignments();
  const asg = assignments.find((a) => a.id === req.params.id);
  if (!asg) return res.status(404).json({ success: false, message: "Tugas tidak ditemukan" });
  res.json({ success: true, data: presentAssignment(asg) });
});

// Auto-generate Title & Description from Uploaded Question File
app.post("/api/assignments/generate-details", requireManager, uploadQuestion.single("attachment"), verifyQuestionContent, async (req, res) => {
  // Berkas hanya untuk dianalisis; tidak disimpan.
  res.on("finish", () => {
    if (req.file) fs.unlink(req.file.path, () => {});
  });
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Berkas soal tidak ditemukan!" });
    }
    const weekNum = parseInt(req.body.week, 10) || 1;
    const filePath = path.join(QUESTIONS_DIR, req.file.filename);
    const details = await generateAssignmentDetailsFromFile(filePath, req.file.mimetype, weekNum);
    res.json({ success: true, title: details.title, description: details.description });
  } catch (err) {
    console.error(`[${req.id}] Generate details error:`, err);
    res.status(500).json({ success: false, message: "Gagal menganalisis berkas soal!" });
  }
});

app.post("/api/assignments", requireManager, uploadQuestion.single("attachment"), verifyQuestionContent, async (req, res) => {
  const { title, course, description, deadline, week, prodi, targetClasses, isGroupTask } = req.body;

  if (!deadline) {
    return res.status(400).json({ success: false, message: "Batas waktu deadline wajib diisi!" });
  }

  const parsedClasses = parseTargetClasses(targetClasses, ["*"]);
  if (!canManageAssignment(req.user, { prodi: prodi || "informatika", targetClasses: parsedClasses })) {
    return forbidUpload(req, res, "membuat tugas untuk kelas ini");
  }

  const weekNum = parseInt(week, 10) || 1;
  let finalTitle = (title || "").trim();
  let finalDescription = (description || "").trim();

  let attachmentUrl = "";
  if (req.file) {
    attachmentUrl = `/uploads/questions/${req.file.filename}`;
    const filePath = path.join(QUESTIONS_DIR, req.file.filename);

    if (!finalTitle || !finalDescription) {
      try {
        const details = await generateAssignmentDetailsFromFile(filePath, req.file.mimetype, weekNum);
        if (!finalTitle) finalTitle = details.title;
        if (!finalDescription) finalDescription = details.description;
      } catch (e) {
        console.error(`[${req.id}] Auto generate on save failed:`, e.message);
      }
    }
  }

  if (!finalTitle) {
    finalTitle = `Week ${weekNum}: Tugas Mandiri Praktikum`;
  }
  if (!finalDescription) {
    finalDescription = `Tugas Mandiri Week ${weekNum}: Kerjakan instruksi sesuai berkas lampiran praktikum.`;
  }

  const newAssignment = {
    week: weekNum,
    title: finalTitle,
    course: (course || "Algoritma & Pemrograman 1").trim(),
    prodi: prodi || "informatika",
    targetClasses: parsedClasses,
    description: finalDescription,
    deadline: new Date(deadline).toISOString(),
    attachmentUrl,
    isGroupTask: isGroupTask === true || isGroupTask === "true",
  };

  const created = await repo.insertAssignment(newAssignment);
  res.json({ success: true, data: presentAssignment(created) });
});

app.put("/api/assignments/:id", requireManager, uploadQuestion.single("attachment"), verifyQuestionContent, async (req, res) => {
  const assignments = await loadAssignments();
  const index = assignments.findIndex((a) => a.id === req.params.id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: "Tugas tidak ditemukan!" });
  }

  const { title, course, description, deadline, week, prodi, targetClasses, isGroupTask } = req.body;
  const current = assignments[index];
  const parsedClasses = parseTargetClasses(targetClasses, current.targetClasses || ["*"]);
  const nextProdi = prodi || current.prodi || "informatika";
  if (
    !canManageAssignment(req.user, current) ||
    !canManageAssignment(req.user, { prodi: nextProdi, targetClasses: parsedClasses })
  ) {
    return forbidUpload(req, res, "mengubah tugas ini");
  }
  const weekNum = week ? parseInt(week, 10) : current.week;

  let finalTitle = title !== undefined ? title.trim() : current.title;
  let finalDescription = description !== undefined ? description.trim() : current.description;

  let attachmentUrl = current.attachmentUrl;
  if (req.file) {
    attachmentUrl = `/uploads/questions/${req.file.filename}`;
    const filePath = path.join(QUESTIONS_DIR, req.file.filename);

    if (!finalTitle || !finalDescription) {
      try {
        const details = await generateAssignmentDetailsFromFile(filePath, req.file.mimetype, weekNum);
        if (!finalTitle) finalTitle = details.title;
        if (!finalDescription) finalDescription = details.description;
      } catch (e) {
        console.error(`[${req.id}] Auto generate on put failed:`, e.message);
      }
    }
  }

  assignments[index] = {
    ...current,
    title: finalTitle || current.title,
    course: course ? course.trim() : current.course,
    prodi: nextProdi,
    targetClasses: parsedClasses,
    description: finalDescription || current.description,
    deadline: deadline ? new Date(deadline).toISOString() : current.deadline,
    week: weekNum,
    attachmentUrl,
    isGroupTask: isGroupTask !== undefined
      ? (isGroupTask === true || isGroupTask === "true")
      : (current.isGroupTask || false),
  };

  await repo.updateAssignment(assignments[index]);
  res.json({ success: true, data: presentAssignment(assignments[index]) });
});

app.delete("/api/assignments/:id", requireManager, async (req, res) => {
  const target = (await loadAssignments()).find((x) => x.id === req.params.id);
  if (!target) return res.status(404).json({ success: false, message: "Tugas tidak ditemukan!" });
  if (!canManageAssignment(req.user, target)) return forbidScope(res, "menghapus tugas ini");

  if (!(await repo.deleteAssignment(target.id))) {
    return res.status(404).json({ success: false, message: "Tugas tidak ditemukan!" });
  }
  const attachment = storedFileName(target.attachmentUrl);
  if (attachment) fs.unlink(path.join(QUESTIONS_DIR, attachment), () => {});
  res.json({ success: true, message: "Tugas berhasil dihapus!" });
});

// Lampiran soal: pengelola sesuai wewenang (sesi) atau peserta tugas dengan NIM + PIN (body, bukan URL).
app.get("/api/assignments/:id/attachment", requireManager, async (req, res) => {
  const asg = (await loadAssignments()).find((a) => a.id === req.params.id);
  if (!asg?.attachmentUrl) return res.status(404).json({ success: false, message: "Lampiran tidak ditemukan." });
  if (filterAssignmentsForUser([asg], req.user).length === 0) return forbidScope(res, "membuka lampiran tugas ini");
  sendStoredFile(res, QUESTIONS_DIR, asg.attachmentUrl);
});

app.post("/api/assignments/:id/attachment", async (req, res) => {
  const student = await authenticateStudent(req, res, req.body?.nim, req.body?.pin);
  if (!student) return;
  const asg = (await loadAssignments()).find((a) => a.id === req.params.id);
  if (!asg?.attachmentUrl) return res.status(404).json({ success: false, message: "Lampiran tidak ditemukan." });
  if (filterAssignmentsForStudent([asg], prodiForClass(student.class), student.class).length === 0) {
    return forbidScope(res, "membuka lampiran tugas ini");
  }
  sendStoredFile(res, QUESTIONS_DIR, asg.attachmentUrl);
});

// ── CEK TUGAS MAHASISWA ──
// Dipakai halaman /cek: NIM + PIN, hasilnya tugas kelasnya sendiri.
app.post("/api/check", async (req, res) => {
  const student = await authenticateStudent(req, res, req.body?.nim, req.body?.pin);
  if (!student) return;
  const nim = student.nim;
  const [students, assignments, submissions] = await Promise.all([
    loadStudents(),
    loadAssignments(),
    loadSubmissions(),
  ]);
  let onsiteAssessments = [];
  let onsiteAttempts = [];
  let onsiteAnswers = [];
  try {
    [onsiteAssessments, onsiteAttempts] = await Promise.all([
      onsiteStore.listAssessments(),
      onsiteStore.listAttemptsByStudent(nim),
    ]);
    onsiteAnswers = await onsiteStore.listAnswersByAttemptIds(
      onsiteAttempts.map((attempt) => attempt.id)
    );
  } catch (err) {
    console.warn(`[${req.id}] [check] gagal memuat hasil asesmen onsite:`, err.message);
  }
  const result = buildStudentCheck({
    students,
    assignments,
    submissions,
    onsiteAssessments,
    onsiteAttempts,
    onsiteAnswers,
    nim,
  });
  if (!result.found) {
    return res.status(404).json({ success: false, message: "NIM tidak terdaftar pada praktikum ini." });
  }
  res.json({ success: true, data: { ...result, contact: await getContact(nim) } });
});

// ── STUDENTS CRUD ──
app.get("/api/monitoring", requireManager, async (req, res) => {
  const { class: studentClass, assignmentId, status, sort, q, page, pageSize } = req.query;
  if (!studentClass || !isClassAuthorized(req.user, studentClass)) return forbidScope(res, "melihat kelas ini");
  const data = await loadMonitoringPage({ studentClass, assignmentId, status, sort, q, page, pageSize });
  if (!data) return res.status(400).json({ success: false, message: "Filter status atau urutan tidak dikenal." });
  data.rows = data.rows.map((r) => ({ ...r, submission: r.submission && presentSubmission(r.submission) }));
  data.classCounts = Object.fromEntries(
    Object.entries(await countStudentsByClass()).filter(([cls]) => isClassAuthorized(req.user, cls))
  );
  res.json({ success: true, data });
});

app.get("/api/students", requireManager, async (req, res) => {
  let students = filterByAuthorizedClass(req.user, await loadStudents(), (s) => s.class);
  if (req.query.class) students = students.filter((s) => s.class === req.query.class);
  const withPin = await nimsWithPin();
  const contacts = await loadContacts();
  res.json({ success: true, data: students.map((s) => ({ ...s, ...contacts.get(s.nim), hasPin: withPin.has(s.nim) })) });
});

/** Mengembalikan pesan galat untuk data mahasiswa yang tak valid, atau null. */
function studentDataProblem({ nim, name, class: cls }) {
  if (!NIM_FORMAT.test(nim)) return `NIM ${String(nim).slice(0, 40)} tidak valid: harus 6-20 digit angka.`;
  if (!name || name.length > 255) return "Nama wajib diisi (maksimal 255 karakter).";
  if (!cls || cls.length > 32) return "Kelas wajib diisi (maksimal 32 karakter).";
  return null;
}

app.post("/api/students", requireManager, async (req, res) => {
  const { nim, name, studentClass } = req.body;
  if (!nim || !name) {
    return res.status(400).json({ success: false, message: "NIM dan Nama wajib diisi!" });
  }
  const newStudent = { nim: String(nim).trim(), name: String(name).trim(), class: (studentClass || defaultClassFor(req.user)).trim() };
  const problem = studentDataProblem(newStudent);
  if (problem) return res.status(400).json({ success: false, message: problem });
  if (!isClassAuthorized(req.user, newStudent.class)) return forbidScope(res, "menambah mahasiswa di kelas ini");

  if (!(await repo.insertStudent(newStudent))) {
    return res.status(400).json({ success: false, message: `NIM ${newStudent.nim} sudah terdaftar!` });
  }
  res.json({ success: true, data: newStudent });
});

app.put("/api/students/:nim", requireManager, async (req, res) => {
  const current = (await loadStudents()).find((s) => s.nim === req.params.nim);
  if (!current) {
    return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  }

  const { name, studentClass } = req.body;
  const next = {
    nim: current.nim,
    name: name ? String(name).trim() : current.name,
    class: studentClass ? String(studentClass).trim() : current.class,
  };
  if (!isClassAuthorized(req.user, current.class) || !isClassAuthorized(req.user, next.class)) {
    return forbidScope(res, "mengubah mahasiswa ini");
  }
  const problem = studentDataProblem(next);
  if (problem) return res.status(400).json({ success: false, message: problem });
  const { email, notifyEnabled } = req.body;
  const contact = { email: email === undefined ? undefined : parseEmail(email), notifyEnabled };
  if (email !== undefined && contact.email === undefined) {
    return res.status(400).json({ success: false, message: "Alamat email tidak valid." });
  }

  await repo.updateStudent(next.nim, next);
  await setContact(next.nim, contact);
  res.json({ success: true, data: next });
});

app.delete("/api/students/:nim", requireManager, async (req, res) => {
  const target = (await loadStudents()).find((s) => s.nim === req.params.nim);
  if (!target) return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  if (!isClassAuthorized(req.user, target.class)) return forbidScope(res, "menghapus mahasiswa ini");

  if (!(await repo.deleteStudent(target.nim))) {
    return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  }
  res.json({ success: true, message: "Mahasiswa berhasil dihapus!" });
});

app.post("/api/students/bulk", requireManager, async (req, res) => {
  const { csvText, defaultClass } = req.body;
  if (!csvText) {
    return res.status(400).json({ success: false, message: "Data teks CSV tidak boleh kosong!" });
  }

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);

  // Format: NIM, Nama, [Kelas]. Satu baris di luar wewenang menolak seluruh impor.
  const rows = lines
    .map((line) => line.split(/[,;\t]/).map((p) => p.trim()))
    .filter((parts) => parts.length >= 2 && parts[0] && parts[1])
    .map(([nim, name, cls]) => ({ nim, name, class: String(cls || defaultClass || defaultClassFor(req.user)).trim() }));
  if (rows.some((r) => !isClassAuthorized(req.user, r.class))) {
    return forbidScope(res, "menambah mahasiswa di kelas pada daftar ini");
  }

  // Satu baris tak valid menolak seluruh impor; baris ganda dalam CSV memakai kemunculan pertama.
  for (const row of rows) {
    const problem = studentDataProblem(row);
    if (problem) return res.status(400).json({ success: false, message: problem });
  }
  const unique = [...new Map(rows.map((r) => [r.nim, r])).values()];
  const addedCount = await repo.insertStudentsIfAbsent(unique);

  res.json({ success: true, addedCount, totalStudents: (await loadStudents()).length });
});

// ── PIN MAHASISWA (pengelola) ──
// PIN ditampilkan sekali di respons ini dan tidak dapat dibaca lagi (hanya hash yang disimpan).
app.post("/api/students/pins", requireManager, async (req, res) => {
  const onlyClass = req.body?.class ? String(req.body.class).trim() : "";
  if (onlyClass && !isClassAuthorized(req.user, onlyClass)) {
    return forbidScope(res, "membuat PIN untuk kelas ini");
  }
  const targets = (await studentsWithoutPin()).filter(
    (s) => isClassAuthorized(req.user, s.class) && (!onlyClass || s.class === onlyClass)
  );
  const data = [];
  for (const s of targets) {
    const pin = generatePin();
    // Permintaan bersamaan tidak boleh menimpa PIN yang sudah ditampilkan ke pengelola lain.
    if (await setStudentPinIfUnset(s.nim, pin)) data.push({ nim: s.nim, name: s.name, class: s.class, pin });
  }
  res.json({ success: true, data });
});

app.post("/api/students/:nim/reset-pin", requireManager, async (req, res) => {
  const target = await findStudent(req.params.nim);
  if (!target) return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  if (!isClassAuthorized(req.user, target.class)) return forbidScope(res, "mereset PIN mahasiswa ini");
  const pin = generatePin();
  await setStudentPin(target.nim, pin);
  res.json({ success: true, data: { nim: target.nim, name: target.name, class: target.class, pin } });
});

// ── IDENTITAS MAHASISWA (NIM + PIN, tanpa sesi) ──
// Data diri dan pengumpulan sendiri; dipakai form pengumpulan untuk memverifikasi identitas,
// mendeteksi pengumpulan ulang, dan menampilkan bonus quiz.
app.post("/api/student/lookup", async (req, res) => {
  const { nim, pin, assignmentId } = req.body || {};
  const student = await authenticateStudent(req, res, nim, pin);
  if (!student) return;
  let submission = null;
  if (assignmentId) {
    const own = (await loadSubmissions()).find(
      (s) => s.assignmentId === assignmentId && s.studentNim === student.nim
    );
    if (own) {
      submission = {
        submittedAt: own.submittedAt,
        fileName: own.fileName,
        quizRank: own.quizRank ?? null,
        quizBonus: own.quizBonus ?? null,
        locked: isResubmitLocked(own),
      };
    }
  }
  res.json({ success: true, data: { student, submission } });
});

// Mahasiswa mengatur sendiri alamat dan pilihan notifikasinya.
app.post("/api/student/contact", async (req, res) => {
  const { nim, pin, email, notifyEnabled } = req.body || {};
  const student = await authenticateStudent(req, res, nim, pin, { requirePin: true });
  if (!student) return;
  const parsed = parseEmail(email);
  if (parsed === undefined) return res.status(400).json({ success: false, message: "Alamat email tidak valid." });
  await setContact(student.nim, { email: parsed, notifyEnabled: notifyEnabled !== false });
  res.json({ success: true, data: await getContact(student.nim) });
});

app.post("/api/student/change-pin", async (req, res) => {
  const { nim, pin, newPin } = req.body || {};
  const student = await authenticateStudent(req, res, nim, pin, { requirePin: true });
  if (!student) return;
  const problem = validateNewPin(newPin, pin);
  if (problem) return res.status(400).json({ success: false, message: problem });
  await setStudentPin(student.nim, newPin);
  res.json({ success: true });
});

// ── SUBMISSIONS & AUTO-GRADING ──
app.get("/api/submissions", requireManager, async (req, res) => {
  const { assignmentId, studentNim } = req.query;
  let submissions = filterByAuthorizedClass(req.user, await loadSubmissions(), (s) => s.studentClass);

  if (assignmentId) {
    submissions = submissions.filter((s) => s.assignmentId === assignmentId);
  }
  if (studentNim) {
    submissions = submissions.filter((s) => s.studentNim === studentNim);
  }

  res.json({ success: true, data: submissions.map(presentSubmission) });
});

// Berkas laporan: pengelola sesuai kelas (sesi) atau pemiliknya dengan NIM + PIN (body, bukan URL).
app.get("/api/submissions/:id/file", requireManager, async (req, res) => {
  const sub = (await loadSubmissions()).find((s) => s.id === req.params.id);
  if (!sub?.filePath) return res.status(404).json({ success: false, message: "Berkas tidak ditemukan." });
  if (!isClassAuthorized(req.user, sub.studentClass)) return forbidScope(res, "membuka berkas ini");
  sendStoredFile(res, SUBMISSIONS_DIR, sub.filePath, sub.fileName);
});

app.post("/api/submissions/:id/file", async (req, res) => {
  const student = await authenticateStudent(req, res, req.body?.nim, req.body?.pin);
  if (!student) return;
  const sub = (await loadSubmissions()).find((s) => s.id === req.params.id && s.studentNim === student.nim);
  if (!sub?.filePath) return res.status(404).json({ success: false, message: "Berkas tidak ditemukan." });
  sendStoredFile(res, SUBMISSIONS_DIR, sub.filePath, sub.fileName);
});

// Student Submission Endpoint (Public)
app.post("/api/submissions", uploadSubmission.single("pdfFile"), verifySubmissionContent, exclusive(async (req, res, next) => {
  // Berkas hanya dipertahankan untuk pengumpulan yang berhasil; jalur penolakan mana pun membuangnya.
  res.on("finish", () => {
    if (req.file && res.statusCode >= 400) fs.unlink(req.file.path, () => {});
  });
  try {
    const { assignmentId, studentNim, studentPin, groupMemberNims } = req.body;

    if (!assignmentId || !studentNim || !req.file) {
      return res.status(400).json({
        success: false,
        message: "Tugas, identitas mahasiswa, dan berkas PDF atau ZIP wajib disertakan!",
      });
    }

    // Identitas dibuktikan dulu sebelum apa pun disimpan.
    const student = await authenticateStudent(req, res, studentNim, studentPin);
    if (!student) return;

    const assignments = await loadAssignments();
    const asg = assignments.find((a) => a.id === assignmentId);
    if (!asg) {
      return res.status(404).json({ success: false, message: "Tugas pekanan tidak ditemukan!" });
    }

    const students = await loadStudents();

    // Parse anggota kelompok (JSON string array NIM tambahan di luar perwakilan)
    let memberNims = [];
    if (groupMemberNims) {
      try {
        const parsed = typeof groupMemberNims === "string" ? JSON.parse(groupMemberNims) : groupMemberNims;
        memberNims = Array.isArray(parsed) ? parsed : [];
      } catch {
        memberNims = [];
      }
    }

    // Tugas personal tapi dikirim anggota -> tolak
    if (!asg.isGroupTask && memberNims.length > 0) {
      return res.status(400).json({ success: false, message: "Tugas ini bukan tugas kelompok." });
    }

    // Tugas kelompok wajib ada anggota
    let groupMembers = null; // array NIM final (ketua duluan)
    if (asg.isGroupTask) {
      const check = validateGroupMembers(
        { assignmentId, leaderNim: student.nim, memberNims, isGroupTask: true },
        students
      );
      if (!check.ok) {
        return res.status(400).json({ success: false, message: check.message });
      }
      groupMembers = check.members;
    }

    // Hanya baris milik perwakilan dan anggotanya untuk tugas ini yang dimuat dan ditulis.
    const submissions = await loadSubmissionsWhere({ assignmentId, nims: groupMembers || [student.nim] });
    const submissionsBefore = [...submissions];

    // Nilai VALIDATED hanya boleh ditimpa setelah pengelola membuka kunci; berlaku juga untuk anggota kelompok.
    for (const nim of groupMembers || [student.nim]) {
      const prev = submissions.find((s) => s.assignmentId === assignmentId && s.studentNim === nim);
      if (!isResubmitLocked(prev)) continue;
      return res.status(409).json({
        success: false,
        message:
          nim === student.nim
            ? "Laporan Anda untuk tugas ini sudah divalidasi pengelola dan terkunci. Hubungi asisten praktikum untuk membuka kunci pengumpulan ulang."
            : `Laporan ${nim} (${prev.studentName}) untuk tugas ini sudah divalidasi pengelola dan terkunci. Minta pengelola membuka kunci pengumpulan ulang.`,
      });
    }

    const submittedAt = new Date().toISOString();
    const penalty = calculateLatePenalty(submittedAt, asg.deadline);

    // Save initial submission record
    const subId = `sub-${Date.now()}`;
    const fileSizeFormatted = `${Math.round(req.file.size / 1024)} KB`;
    const uploadedFilePath = path.join(SUBMISSIONS_DIR, req.file.filename);
    const publicFilePath = `/uploads/submissions/${req.file.filename}`;

    // GroupId: pakai yang lama jika ketua resubmit grup yang sama
    let groupId = null;
    let groupSnapshot = null;
    if (groupMembers) {
      const leaderPrev = submissions.find(
        (s) => s.assignmentId === assignmentId && s.studentNim === student.nim && s.groupId
      );
      groupId = leaderPrev?.groupId || `grp-${Date.now()}`;
      groupSnapshot = groupMembers.map((nim) => {
        const std = students.find((s) => s.nim === nim);
        return { nim, name: std ? std.name : nim };
      });
    }

    const targets = groupMembers
      ? groupMembers.map((nim) => students.find((s) => s.nim === nim)).filter(Boolean)
      : [student];

    const touchedIds = [];
    const replacedFiles = [];
    let anyResubmission = false;

    for (const member of targets) {
      // Check if member already submitted this assignment: overwrite or update
      const existingIndex = submissions.findIndex(
        (s) => s.assignmentId === assignmentId && s.studentNim === member.nim
      );

      const isResubmission = existingIndex !== -1;
      if (isResubmission) anyResubmission = true;
      let previousSubmissionInfo = null;

      if (isResubmission) {
        const prev = submissions[existingIndex];
        replacedFiles.push(prev.filePath);
        previousSubmissionInfo = {
          previousSubmittedAt: prev.submittedAt,
          previousFileName: prev.fileName,
        };
      }

      const submissionData = {
        id: isResubmission ? submissions[existingIndex].id : (member.nim === student.nim ? subId : `sub-${Date.now()}-${member.nim}`),
        assignmentId,
        prodi: asg.prodi || "informatika",
        studentNim: member.nim,
        studentName: member.name,
        studentClass: member.class,
        submittedAt,
        fileName: req.file.originalname,
        filePath: publicFilePath,
        fileSize: fileSizeFormatted,
        isLate: penalty.isLate,
        daysLate: penalty.daysLate,
        penaltyPoints: penalty.penaltyPoints,
        rawScore: null,
        draftScore: null,
        rubricScores: undefined,
        finalScore: null,
        isValidated: false,
        feedback: "",
        isAiIndicated: false,
        aiIndicatedReason: "",
        status: "PENDING_REVIEW",
        gradedAt: null,
        gradedBy: "Draf Rekomendasi Sistem",
        extractedSnippet: "",
        aiStatus: "QUEUED",
        aiError: null,
        isResubmission,
        resubmittedAt: isResubmission ? submittedAt : undefined,
        previousSubmittedAt: previousSubmissionInfo?.previousSubmittedAt,
        previousFileName: previousSubmissionInfo?.previousFileName,
        resubmissionCount: isResubmission
          ? (submissions[existingIndex].resubmissionCount || 0) + 1
          : 0,
        groupId: groupId || undefined,
        groupMembers: groupSnapshot || undefined,
        isGroupLeader: groupId ? member.nim === student.nim : undefined,
        resubmitUnlockedBy: null, // kunci terpasang lagi setelah satu kali pengumpulan ulang
        resubmitUnlockedAt: null,
      };

      if (isResubmission) {
        submissions[existingIndex] = { ...submissions[existingIndex], ...submissionData };
        touchedIds.push(submissions[existingIndex].id);
      } else {
        submissions.push(submissionData);
        touchedIds.push(submissionData.id);
      }
    }

    await repo.saveSubmissionChanges(submissionsBefore, submissions, {
      actor: { username: `mahasiswa:${student.nim}`, name: student.name },
      action: "resubmit",
    });
    const graded = submissionsBefore.filter((s) => s.isValidated);
    if (graded.length) await notifyResubmitted(graded, asg.title, submittedAt);
    // Draf (dan bonus quiz yang menunggu draf) diisi di latar belakang; baris sudah berstatus QUEUED.
    await enqueueGrading(touchedIds).catch((err) => console.error(`[${req.id}] Antrean penilaian:`, err.message));

    // Berkas lama dibuang setelah record baru tersimpan, kecuali masih dipakai submission lain (berkas kelompok).
    for (const oldPath of replacedFiles) {
      const oldName = storedFileName(oldPath);
      if (oldName && (await repo.countSubmissionsUsingFile(oldPath)) === 0) {
        fs.unlink(path.join(SUBMISSIONS_DIR, oldName), () => {});
      }
    }

    // Respond to student cleanly WITHOUT exposing autograding score
    res.json({
      success: true,
      isResubmission: anyResubmission,
      groupId: groupId || undefined,
      memberCount: targets.length,
      message: groupId
        ? `Laporan kelompok berhasil dikumpulkan untuk ${targets.length} anggota.`
        : anyResubmission
        ? "Pengumpulan ulang berhasil! Berkas laporan Anda sebelumnya telah diperbarui."
        : "Laporan praktikum berhasil dikumpulkan dan tersimpan aman di sistem.",
      submission: {
        id: subId,
        submittedAt,
        fileName: req.file.originalname,
        fileSize: fileSizeFormatted,
        isLate: penalty.isLate,
        daysLate: penalty.daysLate,
        isResubmission: anyResubmission,
      },
    });
  } catch (err) {
    next(err);
  }
}));

// Coba ulang penilaian otomatis (hanya untuk draf; nilai tervalidasi tidak disentuh).
app.post("/api/submissions/:id/ai-retry", requireManager, async (req, res) => {
  const [target] = await loadSubmissionsWhere({ id: req.params.id });
  if (!target) return res.status(404).json({ success: false, message: "Pengumpulan tugas tidak ditemukan!" });
  if (!isClassAuthorized(req.user, target.studentClass)) return forbidScope(res, "menilai ulang pengumpulan ini");
  if (target.isValidated) {
    return res.status(409).json({ success: false, message: "Nilai sudah divalidasi, tidak dinilai ulang otomatis." });
  }
  // Sudah antri atau sedang dinilai: biarkan, agar tidak dinilai dua kali.
  if (target.aiStatus !== "QUEUED" && target.aiStatus !== "GRADING") {
    const group = target.groupId
      ? await loadSubmissionsWhere({ assignmentId: target.assignmentId, groupId: target.groupId })
      : [target];
    await enqueueGrading(group.filter((s) => s.filePath === target.filePath).map((s) => s.id));
  }
  const [updated] = await loadSubmissionsWhere({ id: target.id });
  res.json({ success: true, data: presentSubmission(updated) });
});

// Asprak Override / Regrade & Validation Endpoint
app.put("/api/submissions/:id/grade", requireManager, exclusive(async (req, res) => {
  const { finalScore, feedback, isAiIndicated, aiIndicatedReason, rubricScores } = req.body;
  const found = await loadSubmissionsWhere({ id: req.params.id });
  if (found.length === 0) {
    return res.status(404).json({ success: false, message: "Pengumpulan tugas tidak ditemukan!" });
  }
  // Hanya submission ini dan anggota kelompoknya yang dimuat; waktu simpan tak bergantung pada total submission.
  const submissions = found[0].groupId
    ? await loadSubmissionsWhere({ assignmentId: found[0].assignmentId, groupId: found[0].groupId })
    : found;
  const submissionsBefore = [...submissions];
  const index = submissions.findIndex((s) => s.id === req.params.id);
  if (!isClassAuthorized(req.user, submissions[index].studentClass)) return forbidScope(res, "menilai pengumpulan ini");

  const scoreNum = parseFloat(finalScore);
  if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > 100) {
    return res.status(400).json({ success: false, message: "Nilai harus berada di rentang 0-100!" });
  }

  const grader = req.user.name || "Pengajar";

  submissions[index] = {
    ...submissions[index],
    finalScore: scoreNum,
    isValidated: true,
    rubricScores: rubricScores !== undefined ? rubricScores : submissions[index].rubricScores,
    feedback: feedback !== undefined ? feedback.trim() : submissions[index].feedback,
    isAiIndicated: typeof isAiIndicated === "boolean" ? isAiIndicated : submissions[index].isAiIndicated,
    aiIndicatedReason: aiIndicatedReason !== undefined ? aiIndicatedReason : submissions[index].aiIndicatedReason,
    gradedBy: `${grader} (Tervalidasi)`,
    gradedAt: new Date().toISOString(),
    status: "VALIDATED",
  };

  // Laporan yang sudah berbonus menampilkan nilai akhir (termasuk bonus), jadi isian pengajar adalah nilai akhir
  // dan nilai dasarnya dihitung mundur. Laporan tanpa bonus: isian adalah nilai dasar, bonus ditambahkan di atasnya.
  const target = submissions[index];
  const baseScore = Number(target.quizRank) > 0 ? Math.max(0, scoreNum - Number(target.quizBonus || 0)) : scoreNum;
  const quizRecords = await loadQuizBonus({ assignmentId: target.assignmentId });
  const reward = findQuizReward(quizRecords, target.assignmentId, target.studentClass, target.studentNim);
  if (reward) {
    submissions[index] = withQuizBonusApplied(
      { ...target, finalScore: baseScore, quizBaseScore: baseScore },
      reward,
      target.quizBonusBy || grader
    );
    submissions[index].feedback = target.feedback; // catatan pengajar tidak ditimpa teks bonus
  }

  // Propagasi nilai grup: semua anggota dengan groupId sama dapat nilai identik,
  // lalu bonus quiz diterapkan ulang per anggota (rank tiap NIM bisa beda).
  let groupPropagated = 0;
  if (target.groupId) {
    const base = submissions[index];
    for (let i = 0; i < submissions.length; i++) {
      const s = submissions[i];
      if (s.id === base.id) continue;
      if (s.assignmentId !== base.assignmentId || s.groupId !== base.groupId) continue;
      submissions[i] = {
        ...s,
        finalScore: baseScore,
        quizBaseScore: undefined,
        isValidated: true,
        rubricScores: base.rubricScores,
        feedback: base.feedback,
        isAiIndicated: base.isAiIndicated,
        aiIndicatedReason: base.aiIndicatedReason,
        gradedBy: base.gradedBy,
        gradedAt: base.gradedAt,
        status: "VALIDATED",
        groupMembers: base.groupMembers,
      };
      const reward2 = findQuizReward(quizRecords, s.assignmentId, s.studentClass, s.studentNim);
      if (reward2) {
        submissions[i] = withQuizBonusApplied(
          { ...submissions[i], finalScore: baseScore, quizBaseScore: baseScore },
          reward2,
          submissions[i].quizBonusBy || grader
        );
        submissions[i].feedback = base.feedback;
      }
      groupPropagated++;
    }
  }

  const action = submissionsBefore.find((s) => s.id === req.params.id).isValidated ? "regrade" : "validate";
  await repo.saveSubmissionChanges(submissionsBefore, submissions, { actor: req.user, action });
  res.json({ success: true, data: presentSubmission(submissions[index]), groupPropagated });
}));

/** Pengumpulan VALIDATED yang belum dibuka kuncinya oleh pengelola. */
const isResubmitLocked = (sub) => Boolean(sub?.isValidated && !sub.resubmitUnlockedAt);

// Buka kunci pengumpulan ulang untuk submission VALIDATED (dan anggota kelompoknya yang VALIDATED).
app.post("/api/submissions/:id/unlock-resubmit", requireManager, exclusive(async (req, res) => {
  const [target] = await loadSubmissionsWhere({ id: req.params.id });
  if (!target) return res.status(404).json({ success: false, message: "Pengumpulan tugas tidak ditemukan!" });
  if (!isClassAuthorized(req.user, target.studentClass)) return forbidScope(res, "membuka kunci pengumpulan ini");
  const submissions = target.groupId
    ? await loadSubmissionsWhere({ assignmentId: target.assignmentId, groupId: target.groupId })
    : [target];
  const submissionsBefore = [...submissions];
  if (!target.isValidated) {
    return res.status(409).json({ success: false, message: "Pengumpulan ini belum divalidasi, tidak ada kunci yang perlu dibuka." });
  }
  const unlockedAt = new Date().toISOString();
  for (let i = 0; i < submissions.length; i++) {
    const s = submissions[i];
    const sameGroup = target.groupId && s.assignmentId === target.assignmentId && s.groupId === target.groupId;
    if (s.id !== target.id && !(sameGroup && s.isValidated)) continue;
    submissions[i] = { ...s, resubmitUnlockedBy: req.user.name || "Pengajar", resubmitUnlockedAt: unlockedAt };
  }
  await repo.saveSubmissionChanges(submissionsBefore, submissions, { actor: req.user, action: "unlock_resubmit" });
  res.json({ success: true, data: presentSubmission(submissions.find((s) => s.id === target.id)) });
}));

/**
 * Hapus status terlambat secara manual oleh pengajar.
 * Dipakai ketika mahasiswa terlanjur dianggap terlambat padahal pengajar
 * mengizinkan pengumpulan ulang tanpa potongan waktu.
 */
app.post("/api/submissions/:id/on-time", requireManager, exclusive(async (req, res) => {
  const { note } = req.body || {};
  const submissions = await loadSubmissionsWhere({ id: req.params.id });
  const submissionsBefore = [...submissions];
  const index = 0;

  if (submissions.length === 0) {
    return res.status(404).json({ success: false, message: "Pengumpulan tugas tidak ditemukan!" });
  }
  if (!isClassAuthorized(req.user, submissions[index].studentClass)) return forbidScope(res, "mengubah pengumpulan ini");

  const cleared = clearLatePenalty(submissions[index]);
  submissions[index] = {
    ...cleared,
    lateOverrideBy: req.user.name || "Pengajar",
    lateOverrideAt: new Date().toISOString(),
    lateOverrideNote: note ? String(note).trim() : "Ditandai tepat waktu oleh pengajar.",
  };

  await repo.saveSubmissionChanges(submissionsBefore, submissions, { actor: req.user, action: "on_time" });
  res.json({ success: true, data: presentSubmission(submissions[index]) });
}));

// ── REKAP CSV EXPORT ──
const sendCsv = (res, filename, lines) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(lines.join("\n"));
};
const today = () => new Date().toISOString().split("T")[0];

app.get("/api/rekap/csv", requireManager, async (req, res) => {
  const { prodi, class: targetClass } = req.query;
  if (targetClass && targetClass !== "ALL" && !isClassAuthorized(req.user, targetClass)) {
    return forbidScope(res, "mengunduh rekap kelas ini");
  }
  let students = filterByAuthorizedClass(req.user, await loadStudents(), (s) => s.class);
  let assignments = filterAssignmentsForUser(await loadAssignments(), req.user);
  const submissions = await loadSubmissions();

  if (prodi) {
    students = students.filter((s) => prodiClasses(prodi).includes(s.class));
    assignments = assignments.filter((a) => !a.prodi || a.prodi === prodi);
  }
  if (targetClass && targetClass !== "ALL") {
    students = students.filter((s) => s.class === targetClass);
    assignments = filterAssignmentsForStudent(assignments, prodiForClass(targetClass), targetClass);
  }

  // Dua rata-rata dengan dasar hitung di header: hanya yang sudah divalidasi, dan semua tugas
  // (belum kumpul = 0; menunggu review tidak dihitung karena nilainya belum final).
  const headers = [plainCell("NIM"), plainCell("Nama Mahasiswa"), plainCell("Kelas")];
  for (const asg of assignments) headers.push(csvCell(`${asg.title} (Nilai)`), csvCell(`${asg.title} (Status)`));
  headers.push(
    plainCell("Jumlah Tugas Tervalidasi"),
    plainCell("Rata-Rata Tervalidasi"),
    csvCell("Rata-Rata Semua Tugas (Belum Kumpul = 0; Menunggu Review tidak dihitung)")
  );

  const subByKey = new Map(submissions.map((s) => [`${s.assignmentId}|${s.studentNim}`, s]));
  const rows = students.map((std) => {
    const cells = [plainCell(std.nim), csvCell(std.name), plainCell(std.class)];
    let validatedCount = 0;
    let validatedTotal = 0;
    let notSubmitted = 0;
    // "*" berarti semua kelas di prodi tugas itu, bukan lintas prodi.
    const applicable = new Set(filterAssignmentsForStudent(assignments, prodiForClass(std.class), std.class));

    for (const asg of assignments) {
      const sub = subByKey.get(`${asg.id}|${std.nim}`);
      const lateStatus = sub?.isLate ? `Terlambat ${sub.daysLate}h` : "Tepat Waktu";
      if (sub && sub.isValidated && sub.finalScore !== null && sub.finalScore !== undefined) {
        cells.push(csvCell(Number(sub.finalScore)), csvCell(`${sub.isAiIndicated ? `${lateStatus} (AI Indicated)` : lateStatus} (Divalidasi)`));
        validatedCount += 1;
        validatedTotal += Number(sub.finalScore);
      } else if (sub) {
        cells.push(csvCell("Belum Divalidasi"), csvCell(`${lateStatus} (Menunggu Review)`));
      } else if (applicable.has(asg)) {
        cells.push(csvCell(0), csvCell("Belum Kumpul"));
        notSubmitted += 1;
      } else {
        cells.push("", csvCell("Tidak Berlaku"));
      }
    }

    const mean = (total, n) => (n > 0 ? (total / n).toFixed(1) : "0.0");
    cells.push(
      csvCell(validatedCount),
      plainCell(mean(validatedTotal, validatedCount)),
      plainCell(mean(validatedTotal, validatedCount + notSubmitted))
    );
    return cells.join(",");
  });

  sendCsv(res, `Rekap_Nilai_Alpro1_${today()}.csv`, [headers.join(","), ...rows]);
});

// Nilai Asesmen Onsite per mahasiswa dan asesmen (kelas dan prodi sesuai wewenang pengguna).
app.get("/api/rekap/onsite-csv", requireManager, async (req, res) => {
  const { prodi, class: targetClass } = req.query;
  if (targetClass && targetClass !== "ALL" && !isClassAuthorized(req.user, targetClass)) {
    return forbidScope(res, "mengunduh rekap kelas ini");
  }
  let students = filterByAuthorizedClass(req.user, await loadStudents(), (s) => s.class);
  if (targetClass && targetClass !== "ALL") students = students.filter((s) => s.class === targetClass);
  const assessments = (await onsiteStore.listAssessments()).filter(
    (a) => a.status !== "DRAFT" && isProdiAuthorized(req.user, a.prodi) && (!prodi || a.prodi === prodi)
  );

  const STATUS = { IN_PROGRESS: "Berjalan", SUBMITTED: "Menunggu Validasi", VALIDATED: "Divalidasi" };
  const lines = ["NIM,Nama Mahasiswa,Kelas,Asesmen,Mode,Status,Nilai Akhir"];
  for (const assessment of assessments) {
    const attempts = new Map((await onsiteStore.listAttemptsByAssessment(assessment.id)).map((a) => [a.studentNim, a]));
    for (const student of students.filter((s) => isStudentEligible(s, assessment))) {
      const attempt = attempts.get(student.nim);
      const score = attempt?.status === "VALIDATED" && attempt.finalScore !== null ? attempt.finalScore : null;
      lines.push(
        [plainCell(student.nim), csvCell(student.name), plainCell(student.class), csvCell(assessment.title), plainCell(assessment.mode), plainCell(STATUS[attempt?.status] || "Belum Mulai"), csvCell(score)].join(",")
      );
    }
  }
  sendCsv(res, `Rekap_Onsite_Alpro1_${today()}.csv`, lines);
});

// Nilai per Modul satu kelas. format=json hanya melaporkan jumlah yang belum divalidasi (untuk peringatan UI).
const COURSE_NAMES = { informatika: "Algoritma Pemrograman 1", "bisnis-digital": "Basis Data" };
const EXPORT_FORMATS = new Set(["json", "csv", "xlsx", "pdf"]);

app.get("/api/rekap/modul", requireManager, async (req, res) => {
  const { class: studentClass, format } = req.query;
  const prodi = typeof studentClass === "string" ? prodiForClass(studentClass) : null;
  if (!prodi || !EXPORT_FORMATS.has(format)) {
    return res.status(400).json({ success: false, message: "Pilih satu kelas dan format export (csv, xlsx, atau pdf)." });
  }
  if (!isClassAuthorized(req.user, studentClass)) return forbidScope(res, "mengunduh nilai kelas ini");

  const table = buildModulTable({
    studentClass,
    prodi,
    students: await loadStudents(),
    assignments: await loadAssignments(),
    submissions: await loadSubmissions(),
  });
  if (format === "json") return res.json({ success: true, data: { unvalidated: table.unvalidated } });

  const now = new Date();
  const filename = `Nilai_Modul_${studentClass}_${now.toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" })}.${format}`;
  if (format === "csv") return sendCsv(res, filename, [toCsv(table)]);
  res.attachment(filename);
  if (format === "xlsx") return res.send(Buffer.from(await toXlsx(table)));
  writePdf(res, table, {
    title: `Nilai Praktikum ${COURSE_NAMES[prodi]}`,
    subtitle: `Kelas ${studentClass} | Tanggal cetak ${now.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "long" })}`,
  });
});

// Unknown /api routes harus JSON, bukan fallback index.html.
app.use("/api", (_req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint API tidak ditemukan. Pastikan server sudah di-restart dengan kode terbaru.",
  });
});

// Serve Frontend in Production or Fallback (Express 4/5 compatible)
const DIST_DIR = path.join(__dirname, "dist");
if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    })
  );
  app.use((_req, res) => {
    const indexPath = path.join(DIST_DIR, "index.html");
    if (fs.existsSync(indexPath)) {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(indexPath);
    } else {
      res.status(404).send("Not found");
    }
  });
}

app.use(errorHandler);

// Hanya listen bila dijalankan langsung (`node server.js`); modul lain boleh mengimpor `app`.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled rejection:", reason);
  });
  // Kode mahasiswa tidak boleh berjalan tanpa sandbox di production; laporkan mode runner aktif.
  const runnerProblem = runnerConfigProblem();
  if (runnerProblem) {
    console.error(`Konfigurasi runner tidak aman: ${runnerProblem}`);
    process.exit(1);
  }
  for (const line of await runnerSelfCheck()) console.log(line);
  if (process.env.NODE_ENV === "production" && process.env.DB_USER === "root") {
    console.warn("PERINGATAN: DB_USER=root di production. Pakai user dengan hak minimum (lihat docs/operasi.md).");
  }
  try {
    const conn = await connectAdmin();
    try {
      const status = await migrationStatus(conn);
      if (status.pending.length > 0) {
        console.warn(`PERINGATAN skema: ${status.pending.length} migrasi belum terpasang (${status.pending[0]} dst). Jalankan pnpm migrate sebelum melayani pengguna.`);
      } else {
        console.log(`Skema MySQL versi ${status.current}`);
      }
    } finally {
      await conn.end();
    }
  } catch (err) {
    console.warn("Pemeriksaan versi skema dilewati:", err.message);
  }
  // Password plaintext lama di-hash sebelum menerima login; DB mati tidak boleh menahan start.
  try {
    const locked = await lockLegacyPasswords();
    if (locked > 0) {
      console.warn(`${locked} akun masih berpassword plaintext lama dan sudah dikunci. Jalankan \`pnpm set-passwords\` untuk membagikan password awal per akun.`);
    }
  } catch (err) {
    console.warn("Migrasi password lama dilewati:", err.message);
  }
  const server = http.createServer(app);
  attachOnsiteTerminal(server);
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Praktikum Alpro 1 Portal server listening on port ${PORT}`);
    warnIfPdfExtractionUnavailable();
    startNotifier();
    startGradingWorker();
  });
}
