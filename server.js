import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { fileURLToPath } from "node:url";
import { calculateLatePenalty } from "./server/gradingLogic.js";
import { extractTextFromPdf } from "./server/pdfExtractor.js";
import { gradeSubmissionWithAi, generateAssignmentDetailsFromFile } from "./server/aiService.js";
import {
  authenticateUser,
  filterAssignmentsForStudent,
} from "./server/authLogic.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env sederhana (stdlib, tanpa dependency) agar NINE_ROUTER_API_KEY
// terbaca walau server distart tanpa export manual. ponytail: ganti dotenv
// kalau nanti butuh fitur env yang lebih kompleks (expansion, multiline).
try {
  const envPath = path.join(__dirname, ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
} catch { /* abaikan, fallback ke process.env */ }

const app = express();
const PORT = process.env.PORT || 5230;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Storage Directories
const DATA_DIR = path.join(__dirname, "data");
const UPLOADS_DIR = path.join(__dirname, "uploads");
const QUESTIONS_DIR = path.join(UPLOADS_DIR, "questions");
const SUBMISSIONS_DIR = path.join(UPLOADS_DIR, "submissions");

[DATA_DIR, UPLOADS_DIR, QUESTIONS_DIR, SUBMISSIONS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Serve uploaded files statically
app.use("/uploads", express.static(UPLOADS_DIR));

// Serve public directory (templates, static assets)
const PUBLIC_DIR = path.join(__dirname, "public");
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

// Configure Multer for File Uploads
const questionStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, QUESTIONS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = `soal_${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext}`;
    cb(null, safeName);
  },
});

const submissionStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, SUBMISSIONS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = `lap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext}`;
    cb(null, safeName);
  },
});

const uploadQuestion = multer({
  storage: questionStorage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
});

const uploadSubmission = multer({
  storage: submissionStorage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB limit
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) {
      cb(null, true);
    } else {
      cb(new Error("Format berkas harus berupa dokumen PDF!"));
    }
  },
});

// Helper: JSON Persistence with safe read/write
function readJson(fileName, fallback = []) {
  const filePath = path.join(DATA_DIR, fileName);
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
      return fallback;
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error reading ${fileName}:`, err.message);
    return fallback;
  }
}

function writeJson(fileName, data) {
  const filePath = path.join(DATA_DIR, fileName);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// ── AUTH ENDPOINTS ──
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  const users = readJson("users.json", []);
  const authResult = authenticateUser(users, username, password);

  if (authResult) {
    return res.json({
      success: true,
      token: authResult.token,
      user: authResult.user,
    });
  }

  return res.status(401).json({ success: false, message: "Kredensial login salah!" });
});

// ── HEALTH CHECK ──
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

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

// ── ASSIGNMENTS CRUD ──
app.get("/api/assignments", (req, res) => {
  let assignments = readJson("assignments.json", []);
  const submissions = readJson("submissions.json", []);
  const students = readJson("students.json", []);

  const { prodi, class: studentClass } = req.query;
  if (prodi || studentClass) {
    assignments = filterAssignmentsForStudent(assignments, prodi, studentClass);
  }

  // Enrich with stats
  const enriched = assignments.map((asg) => {
    const asgSubs = submissions.filter((s) => s.assignmentId === asg.id);
    const gradedCount = asgSubs.filter((s) => s.status === "GRADED").length;

    // Count eligible students based on targetClasses or prodi
    let eligibleStudents = students;
    if (asg.targetClasses && Array.isArray(asg.targetClasses) && !asg.targetClasses.includes("*")) {
      eligibleStudents = students.filter((s) => asg.targetClasses.includes(s.class));
    } else if (asg.prodi) {
      const prodiClasses = asg.prodi === "informatika" ? ["IF-50-REG-04"] : ["05-01", "05-02", "05-05"];
      eligibleStudents = students.filter((s) => prodiClasses.includes(s.class));
    }

    return {
      ...asg,
      totalSubmitted: asgSubs.length,
      totalGraded: gradedCount,
      totalStudents: eligibleStudents.length,
    };
  });

  res.json({ success: true, data: enriched });
});

app.get("/api/assignments/:id", (req, res) => {
  const assignments = readJson("assignments.json", []);
  const asg = assignments.find((a) => a.id === req.params.id);
  if (!asg) return res.status(404).json({ success: false, message: "Tugas tidak ditemukan" });
  res.json({ success: true, data: asg });
});

// Auto-generate Title & Description from Uploaded Question File
app.post("/api/assignments/generate-details", uploadQuestion.single("attachment"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Berkas soal tidak ditemukan!" });
    }
    const weekNum = parseInt(req.body.week, 10) || 1;
    const filePath = path.join(QUESTIONS_DIR, req.file.filename);
    const details = await generateAssignmentDetailsFromFile(filePath, req.file.mimetype, weekNum);
    res.json({
      success: true,
      title: details.title,
      description: details.description,
      fileName: req.file.filename,
      attachmentUrl: `/uploads/questions/${req.file.filename}`,
    });
  } catch (err) {
    console.error("Generate details error:", err);
    res.status(500).json({ success: false, message: "Gagal menganalisis berkas soal!" });
  }
});

app.post("/api/assignments", uploadQuestion.single("attachment"), async (req, res) => {
  const { title, course, description, deadline, week, prodi, targetClasses } = req.body;

  if (!deadline) {
    return res.status(400).json({ success: false, message: "Batas waktu deadline wajib diisi!" });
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
        console.error("Auto generate on save failed:", e.message);
      }
    }
  }

  if (!finalTitle) {
    finalTitle = `Week ${weekNum}: Tugas Mandiri Praktikum`;
  }
  if (!finalDescription) {
    finalDescription = `Tugas Mandiri Week ${weekNum}: Kerjakan instruksi sesuai berkas lampiran praktikum.`;
  }

  // Parse targetClasses
  let parsedClasses = ["*"];
  if (Array.isArray(targetClasses)) {
    parsedClasses = targetClasses;
  } else if (typeof targetClasses === "string" && targetClasses.trim()) {
    try {
      const parsed = JSON.parse(targetClasses);
      parsedClasses = Array.isArray(parsed) ? parsed : [targetClasses];
    } catch {
      parsedClasses = targetClasses.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

  const assignments = readJson("assignments.json", []);
  const newId = `week-${String(assignments.length + 1).padStart(2, "0")}`;

  const newAssignment = {
    id: newId,
    week: weekNum,
    title: finalTitle,
    course: (course || "Algoritma & Pemrograman 1").trim(),
    prodi: prodi || "informatika",
    targetClasses: parsedClasses,
    description: finalDescription,
    deadline: new Date(deadline).toISOString(),
    attachmentUrl,
    createdAt: new Date().toISOString(),
  };

  assignments.push(newAssignment);
  writeJson("assignments.json", assignments);

  res.json({ success: true, data: newAssignment });
});

app.put("/api/assignments/:id", uploadQuestion.single("attachment"), async (req, res) => {
  const assignments = readJson("assignments.json", []);
  const index = assignments.findIndex((a) => a.id === req.params.id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: "Tugas tidak ditemukan!" });
  }

  const { title, course, description, deadline, week, prodi, targetClasses } = req.body;
  const current = assignments[index];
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
        console.error("Auto generate on put failed:", e.message);
      }
    }
  }

  let parsedClasses = current.targetClasses || ["*"];
  if (targetClasses !== undefined) {
    if (Array.isArray(targetClasses)) {
      parsedClasses = targetClasses;
    } else if (typeof targetClasses === "string" && targetClasses.trim()) {
      try {
        const parsed = JSON.parse(targetClasses);
        parsedClasses = Array.isArray(parsed) ? parsed : [targetClasses];
      } catch {
        parsedClasses = targetClasses.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
  }

  assignments[index] = {
    ...current,
    title: finalTitle || current.title,
    course: course ? course.trim() : current.course,
    prodi: prodi || current.prodi || "informatika",
    targetClasses: parsedClasses,
    description: finalDescription || current.description,
    deadline: deadline ? new Date(deadline).toISOString() : current.deadline,
    week: weekNum,
    attachmentUrl,
  };

  writeJson("assignments.json", assignments);
  res.json({ success: true, data: assignments[index] });
});

app.delete("/api/assignments/:id", (req, res) => {
  let assignments = readJson("assignments.json", []);
  const initialLen = assignments.length;
  assignments = assignments.filter((a) => a.id !== req.params.id);

  if (assignments.length === initialLen) {
    return res.status(404).json({ success: false, message: "Tugas tidak ditemukan!" });
  }

  writeJson("assignments.json", assignments);
  res.json({ success: true, message: "Tugas berhasil dihapus!" });
});

// ── STUDENTS CRUD ──
app.get("/api/students", (_req, res) => {
  const students = readJson("students.json", []);
  res.json({ success: true, data: students });
});

app.post("/api/students", (req, res) => {
  const { nim, name, studentClass } = req.body;
  if (!nim || !name) {
    return res.status(400).json({ success: false, message: "NIM dan Nama wajib diisi!" });
  }

  const students = readJson("students.json", []);
  const cleanNim = nim.trim();

  if (students.some((s) => s.nim === cleanNim)) {
    return res.status(400).json({ success: false, message: `NIM ${cleanNim} sudah terdaftar!` });
  }

  const newStudent = {
    nim: cleanNim,
    name: name.trim(),
    class: (studentClass || "IF-50-REG-04").trim(),
  };

  students.push(newStudent);
  // Sort alphabetically by name
  students.sort((a, b) => a.name.localeCompare(b.name));
  writeJson("students.json", students);

  res.json({ success: true, data: newStudent });
});

app.put("/api/students/:nim", (req, res) => {
  const students = readJson("students.json", []);
  const index = students.findIndex((s) => s.nim === req.params.nim);

  if (index === -1) {
    return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  }

  const { name, studentClass } = req.body;
  students[index] = {
    ...students[index],
    name: name ? name.trim() : students[index].name,
    class: studentClass ? studentClass.trim() : students[index].class,
  };

  writeJson("students.json", students);
  res.json({ success: true, data: students[index] });
});

app.delete("/api/students/:nim", (req, res) => {
  let students = readJson("students.json", []);
  const initialLen = students.length;
  students = students.filter((s) => s.nim !== req.params.nim);

  if (students.length === initialLen) {
    return res.status(404).json({ success: false, message: "Mahasiswa tidak ditemukan!" });
  }

  writeJson("students.json", students);
  res.json({ success: true, message: "Mahasiswa berhasil dihapus!" });
});

app.post("/api/students/bulk", (req, res) => {
  const { csvText, defaultClass } = req.body;
  if (!csvText) {
    return res.status(400).json({ success: false, message: "Data teks CSV tidak boleh kosong!" });
  }

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const students = readJson("students.json", []);
  let addedCount = 0;

  lines.forEach((line) => {
    // Format: NIM, Nama, [Kelas]
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (parts.length >= 2) {
      const nim = parts[0];
      const name = parts[1];
      const cls = parts[2] || defaultClass || "IF-50-REG-04";

      if (nim && name && !students.some((s) => s.nim === nim)) {
        students.push({ nim, name, class: cls });
        addedCount++;
      }
    }
  });

  students.sort((a, b) => a.name.localeCompare(b.name));
  writeJson("students.json", students);

  res.json({ success: true, addedCount, totalStudents: students.length });
});

// ── SUBMISSIONS & AUTO-GRADING ──
app.get("/api/submissions", (req, res) => {
  const { assignmentId, studentNim } = req.query;
  let submissions = readJson("submissions.json", []);

  if (assignmentId) {
    submissions = submissions.filter((s) => s.assignmentId === assignmentId);
  }
  if (studentNim) {
    submissions = submissions.filter((s) => s.studentNim === studentNim);
  }

  res.json({ success: true, data: submissions });
});

// Student Submission Endpoint (Public)
app.post("/api/submissions", uploadSubmission.single("pdfFile"), async (req, res) => {
  try {
    const { assignmentId, studentNim } = req.body;

    if (!assignmentId || !studentNim || !req.file) {
      return res.status(400).json({
        success: false,
        message: "Assignment, identitas Mahasiswa, dan berkas PDF wajib disertakan!",
      });
    }

    const assignments = readJson("assignments.json", []);
    const asg = assignments.find((a) => a.id === assignmentId);
    if (!asg) {
      return res.status(404).json({ success: false, message: "Tugas pekanan tidak ditemukan!" });
    }

    const students = readJson("students.json", []);
    const student = students.find((s) => s.nim === studentNim);
    if (!student) {
      return res.status(404).json({ success: false, message: "Mahasiswa tidak terdaftar!" });
    }

    const submittedAt = new Date().toISOString();
    const penalty = calculateLatePenalty(submittedAt, asg.deadline);

    // Save initial submission record
    const submissions = readJson("submissions.json", []);
    const subId = `sub-${Date.now()}`;
    const fileSizeFormatted = `${Math.round(req.file.size / 1024)} KB`;
    const uploadedFilePath = path.join(SUBMISSIONS_DIR, req.file.filename);
    const publicFilePath = `/uploads/submissions/${req.file.filename}`;

    // Extract text from PDF in background / immediately
    let pdfText = "";
    try {
      pdfText = await extractTextFromPdf(uploadedFilePath);
    } catch (e) {
      console.error("Text extract failed:", e.message);
    }

    // Trigger AI Auto-grading evaluation
    const gradeResult = await gradeSubmissionWithAi(
      asg,
      student,
      pdfText || "Laporan praktikum format PDF.",
      penalty.penaltyPoints
    );

    // Check if student already submitted this assignment: overwrite or update
    const existingIndex = submissions.findIndex(
      (s) => s.assignmentId === assignmentId && s.studentNim === studentNim
    );

    const isResubmission = existingIndex !== -1;
    let previousSubmissionInfo = null;

    if (isResubmission) {
      const prev = submissions[existingIndex];
      previousSubmissionInfo = {
        previousSubmittedAt: prev.submittedAt,
        previousFileName: prev.fileName,
      };
    }

    const submissionData = {
      id: isResubmission ? submissions[existingIndex].id : subId,
      assignmentId,
      prodi: req.body.prodi || "informatika",
      studentNim: student.nim,
      studentName: student.name,
      studentClass: student.class,
      submittedAt,
      fileName: req.file.originalname,
      filePath: publicFilePath,
      fileSize: fileSizeFormatted,
      isLate: penalty.isLate,
      daysLate: penalty.daysLate,
      penaltyPoints: penalty.penaltyPoints,
      rawScore: gradeResult.rawScore,
      draftScore: gradeResult.finalScore,
      rubricScores: gradeResult.rubricScores || undefined,
      finalScore: null,
      isValidated: false,
      feedback: gradeResult.feedback,
      isAiIndicated: Boolean(gradeResult.isAiIndicated),
      aiIndicatedReason: gradeResult.aiIndicatedReason || "",
      status: "PENDING_REVIEW",
      gradedAt: null,
      gradedBy: "Draf Rekomendasi Sistem",
      extractedSnippet: (pdfText || "").slice(0, 500),
      isResubmission,
      resubmittedAt: isResubmission ? submittedAt : undefined,
      previousSubmittedAt: previousSubmissionInfo?.previousSubmittedAt,
      previousFileName: previousSubmissionInfo?.previousFileName,
      resubmissionCount: isResubmission
        ? (submissions[existingIndex].resubmissionCount || 0) + 1
        : 0,
    };

    if (isResubmission) {
      submissions[existingIndex] = { ...submissions[existingIndex], ...submissionData };
    } else {
      submissions.push(submissionData);
    }

    writeJson("submissions.json", submissions);

    // Respond to student cleanly WITHOUT exposing autograding score
    res.json({
      success: true,
      isResubmission,
      message: isResubmission
        ? "Pengumpulan ulang berhasil! Berkas laporan Anda sebelumnya telah diperbarui."
        : "Laporan praktikum berhasil dikumpulkan dan tersimpan aman di sistem.",
      submission: {
        id: submissionData.id,
        submittedAt,
        fileName: req.file.originalname,
        fileSize: fileSizeFormatted,
        isLate: penalty.isLate,
        daysLate: penalty.daysLate,
        isResubmission,
      },
    });
  } catch (err) {
    console.error("Submission error:", err);
    res.status(500).json({ success: false, message: err.message || "Gagal mengunggah laporan!" });
  }
});

// Asprak Override / Regrade & Validation Endpoint
app.put("/api/submissions/:id/grade", (req, res) => {
  const { finalScore, feedback, asprakName, isAiIndicated, aiIndicatedReason, rubricScores } = req.body;
  const submissions = readJson("submissions.json", []);
  const index = submissions.findIndex((s) => s.id === req.params.id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: "Pengumpulan tugas tidak ditemukan!" });
  }

  const scoreNum = parseFloat(finalScore);
  if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > 100) {
    return res.status(400).json({ success: false, message: "Nilai harus berada di rentang 0-100!" });
  }

  const grader = asprakName || "Pengajar";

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

  writeJson("submissions.json", submissions);
  res.json({ success: true, data: submissions[index] });
});

// ── REKAP CSV EXPORT ──
app.get("/api/rekap/csv", (req, res) => {
  const { prodi, class: targetClass } = req.query;
  let students = readJson("students.json", []);
  let assignments = readJson("assignments.json", []);
  const submissions = readJson("submissions.json", []);

  if (prodi) {
    const prodiClasses = prodi === "informatika" ? ["IF-50-REG-04"] : ["05-01", "05-02", "05-05"];
    students = students.filter((s) => prodiClasses.includes(s.class));
    assignments = assignments.filter((a) => !a.prodi || a.prodi === prodi);
  }
  if (targetClass && targetClass !== "ALL") {
    students = students.filter((s) => s.class === targetClass);
    assignments = assignments.filter(
      (a) => !a.targetClasses || a.targetClasses.includes("*") || a.targetClasses.includes(targetClass)
    );
  }

  // Header
  const headers = ["NIM", "Nama Mahasiswa", "Kelas"];
  assignments.forEach((asg) => {
    headers.push(`"${asg.title.replace(/"/g, '""')} (Nilai)"`);
    headers.push(`"${asg.title.replace(/"/g, '""')} (Status)"`);
  });
  headers.push("Rata-Rata Nilai");

  const rows = students.map((std) => {
    const row = [std.nim, `"${std.name.replace(/"/g, '""')}"`, std.class];
    let totalScore = 0;

    assignments.forEach((asg) => {
      const sub = submissions.find(
        (s) => s.assignmentId === asg.id && s.studentNim === std.nim
      );
      if (sub && sub.isValidated && sub.finalScore !== null && sub.finalScore !== undefined) {
        row.push(sub.finalScore);
        const lateStatus = sub.isLate ? `Terlambat ${sub.daysLate}h` : "Tepat Waktu";
        const aiStatus = sub.isAiIndicated ? `${lateStatus} (AI Indicated)` : lateStatus;
        row.push(`"${aiStatus} (Divalidasi)"`);
        totalScore += sub.finalScore;
      } else if (sub) {
        row.push('"Belum Divalidasi"');
        const lateStatus = sub.isLate ? `Terlambat ${sub.daysLate}h` : "Tepat Waktu";
        row.push(`"${lateStatus} (Menunggu Review)"`);
      } else {
        // Tidak mengumpulkan tugas mendapatkan nilai 0
        row.push(0);
        row.push('"Belum Kumpul"');
      }
    });

    const avg = assignments.length > 0 ? (totalScore / assignments.length).toFixed(1) : "0.0";
    row.push(avg);
    return row.join(",");
  });

  const csvContent = [headers.join(","), ...rows].join("\n");
  const filename = `Rekap_Nilai_Alpro1_${new Date().toISOString().split("T")[0]}.csv`;

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csvContent);
});

// Serve Frontend in Production or Fallback (Express 4/5 compatible)
const DIST_DIR = path.join(__dirname, "dist");
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((_req, res) => {
    const indexPath = path.join(DIST_DIR, "index.html");
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      res.status(404).send("Not found");
    }
  });
}

// Start Server
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Praktikum Alpro 1 Portal server listening on port ${PORT}`);
});
