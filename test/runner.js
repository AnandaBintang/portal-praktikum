import assert from "node:assert";
import { setSettings } from "../server/settings.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  buildGoProgram,
  limitedCommand,
  runGoProgram,
  runnerConfigProblem,
  startInteractiveGoProgram,
} from "../server/onsiteRunner.js";
import { createAttemptRateLimiter, createRunLimiter, RunnerBusyError } from "../server/runnerLimits.js";
import { csvCell } from "../server/csv.js";
import {
  calculateLatePenalty,
  clampGrade,
  buildGradingPrompt,
  parseAiGradingResponse,
  detectAiIndicators,
  calculateRubricGrade,
  getGradeClassification,
  getInformatikaClassification,
  applyQuizBonus,
  validateQuizBonusInput,
  validateGroupMembers,
  isAllowedSubmissionFile,
  isTruncatedAiResponse,
  clearLatePenalty,
  reconcileQuizBonusSubmissions,
} from "../server/gradingLogic.js";
import {
  isClassAuthorized,
  isProdiAuthorized,
  filterAssignmentsForStudent,
  filterAssignmentsForUser,
} from "../server/authLogic.js";
import { buildStudentCheck } from "../server/studentCheck.js";
import {
  analyzeExplanationStyle,
  appendIntegrityEvent,
  attemptEndsAt,
  canManageAssessment,
  canManageClasses,
  computeEndsAt,
  computeFinalScore,
  computeQuestionScore,
  describeTextChange,
  effectiveSubmittedAt,
  estimateAddedChars,
  extendEndsAt,
  generateJoinCode,
  needsAnswerAutoGrade,
  parseAutoGradeReviewResponse,
  isAssessmentActive,
  isAssessmentExpired,
  isAttemptActive,
  isRapidInsertion,
  isStudentEligible,
  isValidScore,
  makeClientIntegrityEvent,
  makeIntegrityEvent,
  normalizeJoinCode,
  remainingSeconds,
  validateAssessmentInput,
  validateAssessmentMetadataInput,
  validateAutosavePayload,
  validateReviewScores,
} from "../server/onsiteLogic.js";

// Pemetaan kelas berasal dari pengaturan; unit test memakai nilai awal yang sama dengan migrasi.
setSettings(JSON.parse(fs.readFileSync(new URL("../db/migrations/0015_app-settings.sql", import.meta.url), "utf8").match(/VALUES \(1, '(.*)'\)/)[1]));

console.log("Running Unit Tests: Grading & Penalty Logic (Updated Threshold & AI Indicated)...");

// Submission uploads accept PDF and ZIP, while rejecting unrelated or mismatched files.
{
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "laporan.pdf", mimetype: "application/pdf" }), true);
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "kode.zip", mimetype: "application/zip" }), true);
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "kode.zip", mimetype: "application/octet-stream" }), true);
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "kode.pdf", mimetype: "application/zip" }), false);
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "kode.exe", mimetype: "application/octet-stream" }), false);
  assert.strictEqual(isAllowedSubmissionFile(null), false);
  assert.strictEqual(isAllowedSubmissionFile({ originalname: "laporan.pdf.exe", mimetype: "application/pdf" }), false);
}

// Test 1: On-time submission penalty is 0
{
  const deadline = "2026-09-20T23:59:00.000Z";
  const submittedAt = "2026-09-20T20:00:00.000Z";
  const penalty = calculateLatePenalty(submittedAt, deadline);
  assert.strictEqual(penalty.daysLate, 0);
  assert.strictEqual(penalty.penaltyPoints, 0);
  assert.strictEqual(penalty.isLate, false);
}

// Test 2: 1 day late submission -> -5 points
{
  const deadline = "2026-09-20T23:59:00.000Z";
  const submittedAt = "2026-09-21T12:00:00.000Z";
  const penalty = calculateLatePenalty(submittedAt, deadline);
  assert.strictEqual(penalty.daysLate, 1);
  assert.strictEqual(penalty.penaltyPoints, 5);
  assert.strictEqual(penalty.isLate, true);
}

// Test 3: Floor threshold 2 clamp (minimum score 2/100 if submitted, regardless of late penalty)
{
  // Raw score 50 - 60 penalty = -10 -> must clamp to 2
  const floorScore = clampGrade(50, 60);
  assert.strictEqual(floorScore, 2, "Late submission score should clamp to floor threshold 2");

  // Raw score 10 - 20 penalty = -10 -> must clamp to 2
  const lowFloor = clampGrade(10, 20);
  assert.strictEqual(lowFloor, 2);

  // Raw score 95 - 10 penalty = 85 -> 85
  const normalScore = clampGrade(95, 10);
  assert.strictEqual(normalScore, 85);

  // Raw score 40 - 0 penalty = 40 (objective real score, no floor of 80 or 60)
  const realScore = clampGrade(40, 0);
  assert.strictEqual(realScore, 40, "Objective real score should not be artificially boosted to 80");
}

// Admin menghapus status terlambat: penalti nol dan draf nilai dihitung ulang.
{
  const late = {
    id: "sub-x",
    studentNim: "108072500001",
    assignmentId: "week-1",
    rawScore: 80,
    draftScore: 65,
    finalScore: null,
    isValidated: false,
    isLate: true,
    daysLate: 3,
    penaltyPoints: 15,
  };
  const fixed = clearLatePenalty(late);
  assert.strictEqual(fixed.isLate, false);
  assert.strictEqual(fixed.daysLate, 0);
  assert.strictEqual(fixed.penaltyPoints, 0);
  assert.strictEqual(fixed.draftScore, 80, "Draft score must be recomputed from raw score without penalty");
  assert.strictEqual(fixed.finalScore, null, "Final score stays empty until validated");
  assert.strictEqual(fixed.isValidated, false);

  // Submission tervalidasi: nilai final tidak boleh berubah diam-diam.
  const validated = clearLatePenalty({ ...late, isValidated: true, finalScore: 65, draftScore: 65 });
  assert.strictEqual(validated.isLate, false);
  assert.strictEqual(validated.finalScore, 65);
  assert.strictEqual(validated.draftScore, 65);

  // Arsip ZIP tidak punya rawScore, draf tetap kosong.
  const zip = clearLatePenalty({ ...late, rawScore: 0, draftScore: null });
  assert.strictEqual(zip.draftScore, null);
  assert.strictEqual(zip.isLate, false);

  // Idempoten: submission yang sudah tepat waktu tidak berubah nilainya.
  const onTime = clearLatePenalty({ ...late, isLate: false, daysLate: 0, penaltyPoints: 0, draftScore: 80 });
  assert.strictEqual(onTime.draftScore, 80);
  assert.strictEqual(onTime.isLate, false);
}

// Test 4: Parse AI response JSON with objective score and AI indication
{
  const mockAiOutput = `\`\`\`json
{
  "rawScore": 45,
  "feedback": "Kode Golang mengalami compile error pada tipe data dan rumus belum sesuai.",
  "isAiIndicated": true,
  "aiIndicatedReason": "Format penjelasan menggunakan template khas ChatGPT dan frasa klise AI."
}
\`\`\``;
  const parsed = parseAiGradingResponse(mockAiOutput);
  assert.strictEqual(parsed.rawScore, 45, "Should preserve objective score 45");
  assert.strictEqual(parsed.isAiIndicated, true);
  assert.ok(parsed.aiIndicatedReason.includes("ChatGPT"));
}

// Test 5: Heuristic detection of AI boilerplate text
{
  const aiText = "Sebagai model bahasa AI, tentu berikut adalah kode perhitungan luas lingkaran di Golang.";
  const humanText = "Laporan praktikum modul 1. Kode program menghitung luas lingkaran dan konversi suhu.";
  
  assert.strictEqual(detectAiIndicators(aiText).isAiIndicated, true);
  assert.strictEqual(detectAiIndicators(humanText).isAiIndicated, false);
}

// Test 7: Authorization checking (isClassAuthorized & isProdiAuthorized)
{
  const admin = { role: "admin", assignedClasses: ["*"], prodi: ["informatika", "bisnis-digital"] };
  const asprakIf = { role: "asprak", assignedClasses: ["IF-50-REG-04"], prodi: ["informatika"] };
  const asprakBd = { role: "asprak", assignedClasses: ["05-01", "05-02"], prodi: ["bisnis-digital"] };

  assert.strictEqual(isClassAuthorized(admin, "05-01"), true);
  assert.strictEqual(isClassAuthorized(admin, "IF-50-REG-04"), true);

  assert.strictEqual(isClassAuthorized(asprakIf, "IF-50-REG-04"), true);
  assert.strictEqual(isClassAuthorized(asprakIf, "05-01"), false);

  assert.strictEqual(isClassAuthorized(asprakBd, "05-01"), true);
  assert.strictEqual(isClassAuthorized(asprakBd, "05-05"), false);

  assert.strictEqual(isProdiAuthorized(asprakIf, "informatika"), true);
  assert.strictEqual(isProdiAuthorized(asprakIf, "bisnis-digital"), false);
}

// Test 8: Filter assignments for student based on class and prodi
{
  const sampleAssignments = [
    { id: "asg-if-1", prodi: "informatika", targetClasses: ["IF-50-REG-04"], title: "Task IF 1" },
    { id: "asg-bd-01", prodi: "bisnis-digital", targetClasses: ["05-01"], title: "Task BD 05-01" },
    { id: "asg-bd-all", prodi: "bisnis-digital", targetClasses: ["05-01", "05-02", "05-05"], title: "Task BD All" },
    { id: "asg-global", prodi: "bisnis-digital", targetClasses: ["*"], title: "Global BD" },
  ];

  // Student in BD class 05-01 should see asg-bd-01, asg-bd-all, and asg-global (3 tasks)
  const tasks0501 = filterAssignmentsForStudent(sampleAssignments, "bisnis-digital", "05-01");
  assert.strictEqual(tasks0501.length, 3);
  assert.ok(tasks0501.some((t) => t.id === "asg-bd-01"));
  assert.ok(tasks0501.some((t) => t.id === "asg-bd-all"));
  assert.ok(tasks0501.some((t) => t.id === "asg-global"));
  assert.ok(!tasks0501.some((t) => t.id === "asg-if-1"));

  // Student in BD class 05-02 should see asg-bd-all and asg-global (2 tasks)
  const tasks0502 = filterAssignmentsForStudent(sampleAssignments, "bisnis-digital", "05-02");
  assert.strictEqual(tasks0502.length, 2);
  assert.ok(!tasks0502.some((t) => t.id === "asg-bd-01"));

  // Student in IF class IF-50-REG-04 should only see asg-if-1
  const tasksIf = filterAssignmentsForStudent(sampleAssignments, "informatika", "IF-50-REG-04");
  assert.strictEqual(tasksIf.length, 1);
  assert.strictEqual(tasksIf[0].id, "asg-if-1");
}

// Test 9: 2026 Rubric exact calculations matching official simulation table
{
  // Row 1: 85, 90, 88, 80, 78 -> 85.7
  const mhs1 = {
    strukturLaporan: 85,
    tugasGuided: 90,
    tugasUnguided: 88,
    analisisPemahaman: 80,
    kreativitasInisiatif: 78,
  };
  assert.strictEqual(calculateRubricGrade(mhs1), 85.7);

  // Row 2: 70, 75, 68, 60, 65 -> 68.4
  const mhs2 = {
    strukturLaporan: 70,
    tugasGuided: 75,
    tugasUnguided: 68,
    analisisPemahaman: 60,
    kreativitasInisiatif: 65,
  };
  assert.strictEqual(calculateRubricGrade(mhs2), 68.4);

  // Row 3: 92, 85, 80, 87, 90 -> 85.1
  const mhs3 = {
    strukturLaporan: 92,
    tugasGuided: 85,
    tugasUnguided: 80,
    analisisPemahaman: 87,
    kreativitasInisiatif: 90,
  };
  assert.strictEqual(calculateRubricGrade(mhs3), 85.1);
}

// Test 10: Rubric grade classifications (remidi < 60)
{
  assert.strictEqual(getGradeClassification(90).label, "Sangat Baik");
  assert.strictEqual(getGradeClassification(90).isRemidi, false);

  assert.strictEqual(getGradeClassification(78).label, "Baik");
  assert.strictEqual(getGradeClassification(78).isRemidi, false);

  assert.strictEqual(getGradeClassification(65).label, "Cukup");
  assert.strictEqual(getGradeClassification(65).isRemidi, false);

  assert.strictEqual(getGradeClassification(58).label, "Kurang (Wajib Remidi)");
  assert.strictEqual(getGradeClassification(58).isRemidi, true);
  assert.strictEqual(getGradeClassification(0).isRemidi, true);
}

// Test 11: Parsing AI response for Bisnis Digital with rubricScores
{
  const mockAiOutput = JSON.stringify({
    rubricScores: {
      strukturLaporan: 85,
      tugasGuided: 90,
      tugasUnguided: 88,
      analisisPemahaman: 80,
      kreativitasInisiatif: 78,
    },
    feedback: "Laporan rapi dan perancangan ERD Draw.io sangat baik.",
    isAiIndicated: false,
    aiIndicatedReason: "",
  });

  const res = parseAiGradingResponse(mockAiOutput, "bisnis-digital");
  assert.strictEqual(res.rawScore, 85.7);
  assert.deepStrictEqual(res.rubricScores, {
    strukturLaporan: 85,
    tugasGuided: 90,
    tugasUnguided: 88,
    analisisPemahaman: 80,
    kreativitasInisiatif: 78,
  });
  assert.strictEqual(res.isAiIndicated, false);
}

// Test 11b: Prompt Bisnis Digital sekarang holistik (tanpa guided/unguided),
// dan respons satu rawScore ter-parse apa adanya.
{
  const prompt = buildGradingPrompt(
    { title: "Week 1", description: "Buat skema relasi perpustakaan lengkap." },
    { nim: "9900000001", name: "Mahasiswa Uji" },
    "bisnis-digital"
  );
  assert.strictEqual(prompt.includes("Tugas Guided"), false, "Prompt BD tidak boleh lagi memakai aspek guided");
  assert.strictEqual(prompt.includes("Tugas Unguided"), false, "Prompt BD tidak boleh lagi memakai aspek unguided");
  assert.strictEqual(prompt.includes("rubricScores"), false, "Prompt BD holistik tidak boleh meminta rubricScores");
  assert.ok(prompt.includes("86"), "Prompt harus memuat target label Sangat Baik 86-100");
  assert.ok(prompt.includes("minimal dapat 80") === false, "Prinsip longgar lama (minimal 80) harus digantikan");
  assert.ok(/Sangat Baik/.test(prompt), "Prompt harus menyebut label Sangat Baik");

  const promptIf = buildGradingPrompt(
    { title: "Week 1", description: "Buat program Golang." },
    { nim: "9900000002", name: "Mahasiswa Uji" },
    "informatika"
  );
  assert.ok(promptIf.includes("86"), "Prompt Informatika harus memuat target 86-100");
  assert.strictEqual(promptIf.includes("minimal dapat 80"), false, "Prinsip Informatika lama harus digantikan");

  const res = parseAiGradingResponse(
    JSON.stringify({ rawScore: 88, feedback: "Laporan tuntas dan sesuai soal.", isAiIndicated: false, aiIndicatedReason: "" }),
    "bisnis-digital"
  );
  assert.strictEqual(res.rawScore, 88, "Respons holistik BD harus memakai rawScore model apa adanya");
  assert.strictEqual(res.rubricScores, undefined, "Respons holistik tidak membawa rubricScores");
}

// Test 13: Official Informatika Rubric classification
{
  assert.strictEqual(getInformatikaClassification(100).label, "Lengkap & Benar");
  assert.strictEqual(getInformatikaClassification(90).label, "Lengkap & Benar");
  assert.strictEqual(getInformatikaClassification(90).isRemidi, false);

  assert.strictEqual(getInformatikaClassification(89).label, "Kurang Lengkap, Terstruktur");
  assert.strictEqual(getInformatikaClassification(80).label, "Kurang Lengkap, Terstruktur");
  assert.strictEqual(getInformatikaClassification(80).isRemidi, false);

  assert.strictEqual(getInformatikaClassification(79).label, "Kurang Lengkap, Ada Pemahaman Flow");
  assert.strictEqual(getInformatikaClassification(65).label, "Kurang Lengkap, Ada Pemahaman Flow");
  assert.strictEqual(getInformatikaClassification(65).isRemidi, false);

  assert.strictEqual(getInformatikaClassification(64).label, "Kurang (Wajib Remidi)");
  assert.strictEqual(getInformatikaClassification(64).isRemidi, true);
  assert.strictEqual(getInformatikaClassification(0).isRemidi, true);
}

// Test 14: Quiz bonus reward behavior
{
  assert.deepStrictEqual(
    applyQuizBonus(85, { behavior: "free_laprak", points: 0, rank: 1 }),
    { score: 100, bonus: 0 }
  );
  assert.deepStrictEqual(
    applyQuizBonus(0, { behavior: "free_laprak", points: 0, rank: 4 }),
    { score: 100, bonus: 0 }
  );
  assert.deepStrictEqual(
    applyQuizBonus(85, { behavior: "points", points: 10, rank: 2 }),
    { score: 95, bonus: 10 }
  );
  assert.deepStrictEqual(
    applyQuizBonus(95, { behavior: "points", points: 10, rank: 3 }),
    { score: 100, bonus: 10 }
  );
  assert.deepStrictEqual(
    applyQuizBonus(72, { behavior: "points", points: 15, rank: 1 }),
    { score: 87, bonus: 15 }
  );
  assert.deepStrictEqual(
    applyQuizBonus(80, { behavior: "points", points: 0, rank: 3 }),
    { score: 80, bonus: 0 }
  );
  assert.deepStrictEqual(applyQuizBonus(80, null), { score: 80, bonus: 0 });
}

// Rank assignment changes remove stale effects, then apply the current ranking only.
{
  const rows = [
    { id: "uploaded-a", assignmentId: "week-1", studentClass: "05-01", studentNim: "A", rawScore: 70, draftScore: 70, finalScore: 80, isValidated: true, status: "VALIDATED", quizRank: 2, quizBonus: 10, quizBonusBy: "Tutor", feedback: "Bonus quiz" },
    { id: "uploaded-b", assignmentId: "week-1", studentClass: "05-01", studentNim: "B", rawScore: 60, draftScore: 60, finalScore: 60, isValidated: false, status: "PENDING_REVIEW" },
    { id: "rank1-c", assignmentId: "week-1", studentClass: "05-01", studentNim: "C", rawScore: 100, draftScore: 100, finalScore: 100, isValidated: true, status: "VALIDATED", quizRank: 1, quizBonus: 0, quizBonusBy: "Tutor", quizAutoSubmission: true, feedback: "Peringkat 1 Quizizz mingguan: bebas laporan praktikum, nilai otomatis 100." },
  ];
  const updated = reconcileQuizBonusSubmissions(
    rows,
    "week-1",
    "05-01",
    { id: "qb-1", createdBy: "Tutor", entries: [{ nim: "B", behavior: "free_laprak", points: 0 }] },
    [{ nim: "C", name: "Cora", class: "05-01" }],
    "2026-01-01T00:00:00.000Z"
  );
  assert.strictEqual(updated.find((s) => s.studentNim === "A").quizRank, undefined, "Previous rank holder must lose stale quiz status");
  assert.strictEqual(updated.find((s) => s.studentNim === "A").finalScore, 70, "Previous rank holder's final score returns to pre-bonus base");
  assert.strictEqual(updated.find((s) => s.studentNim === "B").quizRank, 1, "New rank holder receives current rank");
  assert.strictEqual(updated.find((s) => s.studentNim === "B").finalScore, 100);
  assert.strictEqual(updated.some((s) => s.studentNim === "C"), false, "Old auto-generated rank-one attendance row is removed");
  assert.strictEqual(updated.find((s) => s.studentNim === "A").isValidated, true, "Original validation state is restored");

  // Custom top-N: poin di peringkat 1, bebas laprak di peringkat 2 (auto submission).
  const customRows = [
    { id: "sub-a", assignmentId: "week-2", studentClass: "05-01", studentNim: "A", rawScore: 75, draftScore: 75, finalScore: 75, isValidated: false, status: "PENDING_REVIEW" },
  ];
  const customRecord = {
    id: "qb-2",
    createdBy: "Tutor",
    entries: [
      { nim: "A", behavior: "points", points: 15 },
      { nim: "B", behavior: "free_laprak", points: 0 },
    ],
  };
  const customUpdated = reconcileQuizBonusSubmissions(
    customRows,
    "week-2",
    "05-01",
    customRecord,
    [
      { nim: "A", name: "Ani", class: "05-01" },
      { nim: "B", name: "Budi", class: "05-01" },
    ],
    "2026-01-02T00:00:00.000Z"
  );
  const customA = customUpdated.find((s) => s.studentNim === "A");
  const customB = customUpdated.find((s) => s.studentNim === "B");
  assert.strictEqual(customA.quizRank, 1);
  assert.strictEqual(customA.quizBonus, 15);
  assert.strictEqual(customA.finalScore, 90);
  assert.strictEqual(customB.quizRank, 2);
  assert.strictEqual(customB.quizBonus, 0);
  assert.strictEqual(customB.finalScore, 100);
  assert.strictEqual(customB.quizAutoSubmission, true);
}

// Test 15: Quiz bonus input validation
{
  const students = [
    { nim: "108072600030", name: "ABIZAR AL FARIZKY", class: "IF-50-REG-04" },
    { nim: "108072600014", name: "LANGGAM RAMADHAN", class: "IF-50-REG-04" },
    { nim: "108072600010", name: "MARCHELLO SHANE SARAGI", class: "IF-50-REG-04" },
  ];
  const base = {
    assignmentId: "week-04",
    studentClass: "IF-50-REG-04",
    entries: [
      { nim: "108072600030", behavior: "points", points: 15 },
      { nim: "108072600014", behavior: "free_laprak", points: 0 },
      { nim: "108072600010", behavior: "points", points: 7 },
    ],
  };
  const checked = validateQuizBonusInput(base, students);
  assert.strictEqual(checked.ok, true);
  assert.deepStrictEqual(checked.entries, base.entries);

  const dup = {
    ...base,
    entries: [...base.entries, { nim: "108072600030", behavior: "points", points: 5 }],
  };
  assert.strictEqual(validateQuizBonusInput(dup, students).ok, false);

  const outsider = {
    ...base,
    entries: [{ nim: "999999999999", behavior: "points", points: 5 }],
  };
  assert.strictEqual(validateQuizBonusInput(outsider, students).ok, false);

  const empty = { assignmentId: "", studentClass: "", entries: [] };
  assert.strictEqual(validateQuizBonusInput(empty, students).ok, false);

  // Baris kosong diabaikan, minimal satu peringkat terisi.
  const partial = { ...base, entries: base.entries.slice(0, 2) };
  const partialChecked = validateQuizBonusInput(partial, students);
  assert.strictEqual(partialChecked.ok, true);
  assert.strictEqual(partialChecked.entries.length, 2);

  assert.strictEqual(
    validateQuizBonusInput({
      assignmentId: "week-04",
      studentClass: "IF-50-REG-04",
      entries: [{ nim: "108072600030", behavior: "points", points: 0 }],
    }, students).ok,
    false
  );
  assert.strictEqual(
    validateQuizBonusInput({
      assignmentId: "week-04",
      studentClass: "IF-50-REG-04",
      entries: [{ nim: "108072600030", behavior: "unknown", points: 5 }],
    }, students).ok,
    false
  );
}

// Test 16: Group members validation (min 2 orang, sekelas, tugas grup)
{
  const students = [
    { nim: "108112500013", name: "BRYKSON LUMBAN RAJA", class: "05-01" },
    { nim: "108112500014", name: "ANGGOTA SATU", class: "05-01" },
    { nim: "108112500015", name: "ANGGOTA DUA", class: "05-01" },
    { nim: "108112500079", name: "LUAR KELAS", class: "05-02" },
  ];
  const base = {
    assignmentId: "week-05",
    leaderNim: "108112500013",
    memberNims: ["108112500014", "108112500015"],
    isGroupTask: true,
  };
  const ok = validateGroupMembers(base, students);
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual(ok.members, ["108112500013", "108112500014", "108112500015"]);

  // Ketua ikut terpilih di anggota -> dikeluarkan otomatis, tetap valid
  const dupLeader = { ...base, memberNims: ["108112500013", "108112500014"] };
  assert.deepStrictEqual(validateGroupMembers(dupLeader, students).members, ["108112500013", "108112500014"]);

  // Kurang dari 2 orang
  assert.strictEqual(validateGroupMembers({ ...base, memberNims: [] }, students).ok, false);

  // NIM tidak terdaftar
  assert.strictEqual(validateGroupMembers({ ...base, memberNims: ["999"] }, students).ok, false);

  // Anggota beda kelas
  assert.strictEqual(validateGroupMembers({ ...base, memberNims: ["108112500079"] }, students).ok, false);

  // Tugas personal tapi kirim anggota
  assert.strictEqual(validateGroupMembers({ ...base, isGroupTask: false }, students).ok, false);
}

// Respons model yang menyentuh batas max_tokens tidak boleh dipakai sebagai nilai akhir.
{
  assert.strictEqual(isTruncatedAiResponse({ finish_reason: "length" }), true);
  assert.strictEqual(isTruncatedAiResponse({ finish_reason: "stop" }), false);
  assert.strictEqual(isTruncatedAiResponse({ finish_reason: null }), false);
  assert.strictEqual(isTruncatedAiResponse(null), false);
  assert.strictEqual(isTruncatedAiResponse(undefined), false);
}


// --- Cek tugas mahasiswa: status per tugas dan ringkasannya ---

{
  const students = [
    { nim: "108072600098", name: "ABHIZAR IBNU PRAJATAMA", class: "IF-50-REG-04" },
    { nim: "108112500014", name: "MAHASISWA BD", class: "05-01" },
  ];
  const now = new Date("2026-12-10T00:00:00.000Z");
  const assignments = [
    { id: "week-1", title: "Week 1", prodi: "informatika", week: 1, deadline: "2026-12-01T00:00:00.000Z", targetClasses: ["IF-50-REG-04"] },
    { id: "week-2", title: "Week 2", prodi: "informatika", week: 2, deadline: "2026-12-02T00:00:00.000Z", targetClasses: ["IF-50-REG-04"] },
    { id: "week-3", title: "Week 3", prodi: "informatika", week: 3, deadline: "2026-12-20T00:00:00.000Z", targetClasses: ["IF-50-REG-04"] },
    { id: "week-4", title: "Week 4", prodi: "informatika", week: 4, deadline: "2026-12-03T00:00:00.000Z", targetClasses: ["IF-50-REG-04"] },
    { id: "week-5", title: "Week 5", prodi: "bisnis-digital", week: 5, deadline: "2026-12-04T00:00:00.000Z", targetClasses: ["05-01"] },
    { id: "week-6", title: "Week 6", prodi: "informatika", week: 6, deadline: "2026-12-05T00:00:00.000Z", targetClasses: ["IF-50-REG-04"], isGroupTask: true },
  ];
  const submissions = [
    { id: "s1", assignmentId: "week-1", studentNim: "108072600098", status: "VALIDATED", isValidated: true, finalScore: 88, feedback: "bagus" },
    { id: "s2", assignmentId: "week-2", studentNim: "108072600098", status: "PENDING_REVIEW", isValidated: false, draftScore: 75, finalScore: null },
    { id: "s3", assignmentId: "week-6", studentNim: "108072600099", status: "VALIDATED", isValidated: true, finalScore: 90,
      groupMembers: [{ nim: "108072600099", name: "KETUA" }, { nim: "108072600098", name: "ABHIZAR IBNU PRAJATAMA" }] },
  ];

  const result = buildStudentCheck({ students, assignments, submissions, nim: "108072600098", now });
  assert.strictEqual(result.found, true);
  assert.strictEqual(result.student.class, "IF-50-REG-04");
  assert.strictEqual(result.student.prodi, "informatika");

  const byId = Object.fromEntries(result.items.map((i) => [i.assignmentId, i]));
  assert.strictEqual(result.items.length, 5, "hanya tugas kelasnya yang dihitung");
  assert.strictEqual(byId["week-1"].status, "graded");
  assert.strictEqual(byId["week-1"].score, 88);
  assert.strictEqual(byId["week-2"].status, "pending");
  assert.strictEqual(byId["week-2"].score, null, "nilai draf tidak boleh bocor");
  assert.strictEqual(byId["week-3"].status, "open");
  assert.strictEqual(byId["week-4"].status, "late");
  assert.strictEqual(byId["week-6"].status, "graded", "anggota kelompok dihitung sudah mengumpul");
  assert.strictEqual(byId["week-6"].score, 90);

  assert.strictEqual(result.summary.total, 5);
  assert.strictEqual(result.summary.graded, 2);
  assert.strictEqual(result.summary.pending, 1);
  assert.strictEqual(result.summary.open, 1);
  assert.strictEqual(result.summary.late, 1);
  assert.strictEqual(result.summary.notSubmitted, 2);
  assert.strictEqual(result.summary.average, 89, "rata-rata hanya dari nilai tervalidasi");

  const missing = buildStudentCheck({ students, assignments, submissions, nim: "000", now });
  assert.strictEqual(missing.found, false);

  // Hasil Asesmen Onsite: hanya asesmen kelas/prodi yang tampil, nilai & catatan
  // hanya untuk Percobaan yang sudah divalidasi.
  const onsiteAssessments = [
    { id: "oa-1", title: "Onsite 1", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "CLOSED", mode: "onsite", endsAt: "2026-12-05T00:00:00.000Z", questions: [{ id: "q1", position: 1, points: 40 }, { id: "q2", position: 2, points: 60 }] },
    { id: "oa-2", title: "Take-home 2", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "LIVE", mode: "takehome", endsAt: "2026-12-15T00:00:00.000Z", questions: [{ id: "q3", position: 1 }] },
    { id: "oa-3", title: "Pending", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "CLOSED", questions: [] },
    { id: "oa-4", title: "Draft", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "DRAFT", questions: [] },
    { id: "oa-5", title: "Prodi lain", prodi: "bisnis-digital", targetClasses: ["05-01"], status: "CLOSED", questions: [] },
    { id: "oa-6", title: "Sedang jalan", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "LIVE", questions: [] },
    { id: "oa-7", title: "Belum mulai", prodi: "informatika", targetClasses: ["IF-50-REG-04"], status: "CLOSED", questions: [] },
  ];
  const onsiteAttempts = [
    { id: "att-1", assessmentId: "oa-1", studentNim: "108072600098", status: "VALIDATED", finalScore: 88, submittedAt: "2026-12-04T10:00:00.000Z", validatedAt: "2026-12-06T10:00:00.000Z" },
    { id: "att-2", assessmentId: "oa-3", studentNim: "108072600098", status: "SUBMITTED", finalScore: 99, submittedAt: "2026-12-04T11:00:00.000Z" },
    { id: "att-3", assessmentId: "oa-6", studentNim: "108072600098", status: "IN_PROGRESS" },
  ];
  const onsiteAnswers = [
    { attemptId: "att-1", questionId: "q2", codeScore: 70, explanationScore: 80, feedback: "Catatan soal dua" },
    { attemptId: "att-1", questionId: "q1", codeScore: 100, explanationScore: 90, feedback: "Catatan soal satu" },
    { attemptId: "att-2", questionId: "q3", codeScore: 100, explanationScore: 90, feedback: "Catatan draft" },
  ];
  const withOnsite = buildStudentCheck({
    students,
    assignments,
    submissions,
    onsiteAssessments,
    onsiteAttempts,
    onsiteAnswers,
    nim: "108072600098",
    now,
  });
  assert.strictEqual(withOnsite.onsite.items.length, 5, "hanya asesmen kelas/prodi non-draft");
  const onsiteById = Object.fromEntries(withOnsite.onsite.items.map((i) => [i.assessmentId, i]));
  assert.strictEqual(onsiteById["oa-1"].status, "validated");
  assert.strictEqual(onsiteById["oa-1"].score, 88);
  assert.strictEqual(onsiteById["oa-1"].questionResults.length, 2);
  assert.deepStrictEqual(onsiteById["oa-1"].questionResults.map((q) => q.questionId), ["q1", "q2"]);
  assert.strictEqual(onsiteById["oa-1"].questionResults[0].feedback, "Catatan soal satu");
  assert.strictEqual(onsiteById["oa-3"].status, "pending");
  assert.strictEqual(onsiteById["oa-3"].score, null, "nilai belum validasi tidak boleh bocor");
  assert.strictEqual(onsiteById["oa-3"].questionResults.length, 0, "catatan belum validasi tidak boleh bocor");
  assert.strictEqual(onsiteById["oa-6"].status, "in_progress");
  assert.strictEqual(onsiteById["oa-7"].status, "not_started");
  assert.strictEqual(withOnsite.onsite.summary.total, 5);
  assert.strictEqual(withOnsite.onsite.summary.validated, 1);
  assert.strictEqual(withOnsite.onsite.summary.pending, 1);
  assert.strictEqual(withOnsite.onsite.summary.inProgress, 1);
  assert.strictEqual(withOnsite.onsite.summary.notStarted, 2);
  assert.strictEqual(withOnsite.onsite.summary.average, 88);
}

// --- Asesmen Onsite: kode, validasi, timer, skor, integritas, RBAC ---
{
  // Kode join: 6 karakter, huruf besar/angka, unik terhadap kode lama.
  const fixedRng = () => 0;
  assert.strictEqual(generateJoinCode([], fixedRng), "AAAAAA");
  assert.strictEqual(generateJoinCode(["AAAAAA"], () => 1 / 32), "BBBBBB");
  assert.strictEqual(normalizeJoinCode(" ab-c 23 "), "ABC23");
  assert.strictEqual(generateJoinCode([], () => 0).length, 6);
  // Kode asesmen berasal dari sumber acak aman, bukan Math.random.
  const realRandom = Math.random;
  Math.random = () => assert.fail("generateJoinCode memakai Math.random");
  try {
    assert.match(generateJoinCode([]), /^[A-Z0-9]{6}$/);
  } finally {
    Math.random = realRandom;
  }

  // Validasi input asesmen dan soal.
  const validInput = {
    title: "Asesmen Onsite 1",
    instructions: "Kerjakan semua soal",
    prodi: "informatika",
    targetClasses: ["IF-50-REG-04"],
    durationMinutes: 60,
    questions: [
      { prompt: "Buat program hello", language: "go", starterCode: "package main", points: 40 },
      { prompt: "Jelaskan loop", language: "go", starterCode: "", points: 60 },
    ],
  };
  const parsed = validateAssessmentInput(validInput);
  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.data.questions.length, 2);
  assert.strictEqual(parsed.data.questions[0].position, 1);
  assert.strictEqual(parsed.data.questions[0].promptFormat, "markdown");
  const richParsed = validateAssessmentInput({
    ...validInput,
    questions: [
      {
        prompt: "<p>Tulis <strong>program</strong> hello</p>",
        promptFormat: "rich",
        language: "go",
        starterCode: "",
        points: 40,
      },
    ],
  });
  assert.strictEqual(richParsed.ok, true);
  assert.strictEqual(richParsed.data.questions[0].promptFormat, "rich");
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      questions: [{ prompt: "<p><br></p>", promptFormat: "rich", language: "go", points: 10 }],
    }).ok,
    false,
    "rich text tanpa isi harus ditolak"
  );
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      questions: [{ prompt: "x", promptFormat: "html", language: "go", points: 10 }],
    }).ok,
    false
  );
  assert.strictEqual(validateAssessmentInput({ ...validInput, questions: [] }).ok, false);
  assert.strictEqual(validateAssessmentInput({ ...validInput, durationMinutes: 0 }).ok, false);
  assert.strictEqual(parsed.data.mode, "onsite");
  const takehomeParsed = validateAssessmentInput({
    ...validInput,
    mode: "takehome",
    durationMinutes: 45,
    deadlineAt: "2026-12-25T23:59:00.000Z",
  });
  assert.strictEqual(takehomeParsed.ok, true);
  assert.strictEqual(takehomeParsed.data.mode, "takehome");
  assert.strictEqual(takehomeParsed.data.durationMinutes, 45);
  assert.strictEqual(takehomeParsed.data.deadlineAt, "2026-12-25T23:59:00.000Z");
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      mode: "takehome",
      durationMinutes: 45,
      endsAt: "2026-12-25T23:59:00.000Z",
    }).data.deadlineAt,
    "2026-12-25T23:59:00.000Z",
    "data tersimpan memakai endsAt sebagai deadline"
  );
  assert.strictEqual(
    validateAssessmentInput({ ...validInput, mode: "takehome" }).ok,
    false,
    "take-home wajib deadline"
  );
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      mode: "takehome",
      durationMinutes: 0,
      deadlineAt: "2026-12-25T23:59:00.000Z",
    }).ok,
    false,
    "take-home wajib durasi"
  );
  assert.strictEqual(
    validateAssessmentInput({ ...validInput, mode: "takehome", deadlineAt: "bukan-tanggal" }).ok,
    false
  );
  assert.strictEqual(validateAssessmentInput({ ...validInput, mode: "apa" }).ok, false);
  const metaParsed = validateAssessmentMetadataInput({
    title: "  Judul Baru  ",
    instructions: "Instruksi baru",
  });
  assert.strictEqual(metaParsed.ok, true);
  assert.strictEqual(metaParsed.data.title, "Judul Baru");
  assert.strictEqual(metaParsed.data.instructions, "Instruksi baru");
  assert.strictEqual(metaParsed.data.deadlineAt, undefined);
  assert.strictEqual(
    validateAssessmentMetadataInput({
      title: "Judul",
      instructions: "",
      deadlineAt: "2026-12-25T23:59:00.000Z",
    }).data.deadlineAt,
    "2026-12-25T23:59:00.000Z"
  );
  assert.strictEqual(validateAssessmentMetadataInput({ title: "", instructions: "" }).ok, false);
  assert.strictEqual(
    validateAssessmentMetadataInput({ title: "x".repeat(301), instructions: "" }).ok,
    false
  );
  assert.strictEqual(
    validateAssessmentMetadataInput({ title: "Judul", instructions: "x".repeat(20001) }).ok,
    false
  );
  assert.strictEqual(
    validateAssessmentMetadataInput({ title: "Judul", instructions: "", deadlineAt: "nope" }).ok,
    false
  );
  assert.strictEqual(
    validateAssessmentInput({ ...validInput, targetClasses: ["05-01"] }).ok,
    false,
    "kelas prodi lain harus ditolak"
  );
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      questions: [{ prompt: "x", language: "cobol", points: 10 }],
    }).ok,
    false
  );
  assert.strictEqual(
    validateAssessmentInput({
      ...validInput,
      questions: [{ prompt: "x", language: "go", points: 0 }],
    }).ok,
    false
  );

  // RBAC: kelas & prodi.
  const asprakIf = {
    username: "asprak.if",
    role: "asprak",
    prodi: ["informatika"],
    assignedClasses: ["IF-50-REG-04"],
  };
  const admin = {
    username: "admin",
    role: "admin",
    prodi: ["informatika", "bisnis-digital"],
    assignedClasses: ["*"],
  };
  const assessmentIf = {
    prodi: "informatika",
    targetClasses: ["IF-50-REG-04"],
  };
  assert.strictEqual(canManageClasses(asprakIf, "informatika", ["IF-50-REG-04"]), true);
  assert.strictEqual(canManageClasses(asprakIf, "informatika", ["05-01"]), false);
  assert.strictEqual(canManageClasses(asprakIf, "bisnis-digital", ["IF-50-REG-04"]), false);
  assert.strictEqual(canManageAssessment(asprakIf, assessmentIf), true);
  assert.strictEqual(
    canManageAssessment(asprakIf, { prodi: "informatika", targetClasses: ["05-01"] }),
    false
  );
  assert.strictEqual(canManageAssessment(admin, assessmentIf), true);

  // Timer global.
  const start = "2026-12-18T01:00:00.000Z";
  const ends = computeEndsAt(start, 90);
  assert.strictEqual(ends, "2026-12-18T02:30:00.000Z");
  const live = { status: "LIVE", startedAt: start, endsAt: ends };
  assert.strictEqual(isAssessmentActive(live, new Date("2026-12-18T01:00:00.000Z")), true);
  assert.strictEqual(isAssessmentActive(live, new Date("2026-12-18T02:30:00.000Z")), false);
  assert.strictEqual(isAssessmentActive({ ...live, status: "DRAFT" }, new Date("2026-12-18T01:10:00.000Z")), false);
  assert.strictEqual(isAssessmentExpired(live, new Date("2026-12-18T02:31:00.000Z")), true);
  assert.strictEqual(remainingSeconds(ends, new Date("2026-12-18T02:29:00.000Z")), 60);
  assert.strictEqual(remainingSeconds(ends, new Date("2026-12-18T03:00:00.000Z")), 0);
  assert.strictEqual(
    extendEndsAt(ends, 15, new Date("2026-12-18T02:00:00.000Z")),
    "2026-12-18T02:45:00.000Z"
  );
  assert.strictEqual(
    effectiveSubmittedAt(live, new Date("2026-12-18T02:35:00.000Z")),
    ends,
    "attempt kedaluwarsa disubmit pada endsAt"
  );
  assert.strictEqual(
    effectiveSubmittedAt(live, new Date("2026-12-18T02:00:00.000Z")),
    "2026-12-18T02:00:00.000Z"
  );

  // Take-home: timer per Percobaan, dipotong Deadline.
  const takehomeLive = {
    status: "LIVE",
    mode: "takehome",
    startedAt: "2026-12-18T01:00:00.000Z",
    endsAt: "2026-12-18T23:59:00.000Z",
    durationMinutes: 60,
  };
  const attemptAt = (startedAt) => ({ status: "IN_PROGRESS", startedAt });
  assert.strictEqual(
    attemptEndsAt(takehomeLive, attemptAt("2026-12-18T10:00:00.000Z")),
    "2026-12-18T11:00:00.000Z",
    "durasi 60 menit berlaku dari mulai"
  );
  assert.strictEqual(
    attemptEndsAt(takehomeLive, attemptAt("2026-12-18T23:30:00.000Z")),
    "2026-12-18T23:59:00.000Z",
    "batas percobaan dipotong deadline"
  );
  assert.strictEqual(
    isAttemptActive(takehomeLive, attemptAt("2026-12-18T10:00:00.000Z"), new Date("2026-12-18T10:30:00.000Z")),
    true
  );
  assert.strictEqual(
    isAttemptActive(takehomeLive, attemptAt("2026-12-18T10:00:00.000Z"), new Date("2026-12-18T11:00:00.000Z")),
    false,
    "percobaan take-home habis sesuai durasi"
  );
  assert.strictEqual(
    isAttemptActive(takehomeLive, attemptAt("2026-12-18T23:30:00.000Z"), new Date("2026-12-18T23:58:00.000Z")),
    true
  );
  assert.strictEqual(
    isAttemptActive(takehomeLive, attemptAt("2026-12-18T23:30:00.000Z"), new Date("2026-12-18T23:59:00.000Z")),
    false
  );
  assert.strictEqual(
    effectiveSubmittedAt(takehomeLive, new Date("2026-12-18T12:00:00.000Z"), attemptAt("2026-12-18T10:00:00.000Z")),
    "2026-12-18T11:00:00.000Z",
    "submit otomatis pada akhir durasi percobaan"
  );

  // Eligibility mahasiswa.
  assert.strictEqual(isStudentEligible({ class: "IF-50-REG-04" }, assessmentIf), true);
  assert.strictEqual(isStudentEligible({ class: "05-01" }, assessmentIf), false);
  assert.strictEqual(isStudentEligible({ class: "05-01" }, { prodi: "bisnis-digital", targetClasses: ["*"] }), true);
  assert.strictEqual(isStudentEligible({ class: "IF-50-REG-04" }, { prodi: "bisnis-digital", targetClasses: ["*"] }), false);

  // Skor: rata-rata kode+penjelasan, nilai akhir berbobot poin, 1 desimal.
  assert.strictEqual(computeQuestionScore(80, 90), 85);
  assert.strictEqual(computeQuestionScore(71, 80), 75.5);
  assert.strictEqual(isValidScore(0), true);
  assert.strictEqual(isValidScore(100), true);
  assert.strictEqual(isValidScore(101), false);
  assert.strictEqual(isValidScore(-1), false);
  assert.strictEqual(isValidScore(""), false);
  const questions = [
    { id: "q1", points: 30 },
    { id: "q2", points: 70 },
  ];
  const scores = new Map([
    ["q1", { codeScore: 100, explanationScore: 80 }], // 90
    ["q2", { codeScore: 50, explanationScore: 70 }],  // 60
  ]);
  assert.strictEqual(computeFinalScore(questions, scores), 69, "0.3*90 + 0.7*60 = 69");
  assert.strictEqual(
    computeFinalScore(questions, new Map([["q1", { codeScore: 100, explanationScore: 80 }]])),
    null,
    "skor belum lengkap tidak menghasilkan nilai"
  );
  assert.strictEqual(
    validateReviewScores(questions, [
      { questionId: "q1", codeScore: 80, explanationScore: 80 },
      { questionId: "q2", codeScore: 80, explanationScore: 80 },
    ]).ok,
    true
  );
  const missingScore = validateReviewScores(questions, [
    { questionId: "q1", codeScore: 80, explanationScore: null },
    { questionId: "q2", codeScore: 80, explanationScore: 80 },
  ]);
  assert.strictEqual(missingScore.ok, false);
  assert.strictEqual(
    validateReviewScores(questions, [
      { questionId: "q1", codeScore: 0, explanationScore: 0 },
      { questionId: "q2", codeScore: 0, explanationScore: 0 },
    ]).ok,
    true,
    "nilai 0 adalah skor valid"
  );

  // Autosave payload & event integritas.
  assert.strictEqual(validateAutosavePayload({ code: "package main", explanation: "ok" }).ok, true);
  assert.strictEqual(validateAutosavePayload({ code: 123, explanation: "ok" }).ok, false);
  assert.strictEqual(
    validateAutosavePayload({ code: "x".repeat(100001), explanation: "" }).ok,
    false
  );
  const ev1 = makeIntegrityEvent("tab_hidden", new Date("2026-12-18T01:10:00.000Z"));
  const ev2 = makeIntegrityEvent("fullscreen_exit", new Date("2026-12-18T01:11:00.000Z"));
  assert.deepStrictEqual(ev1, { type: "tab_hidden", at: "2026-12-18T01:10:00.000Z" });
  assert.strictEqual(makeIntegrityEvent("copy_paste"), null);
  const events = appendIntegrityEvent(appendIntegrityEvent([], ev1), ev2);
  assert.strictEqual(events.length, 2);
  assert.strictEqual(events[1].type, "fullscreen_exit");
  assert.deepStrictEqual(appendIntegrityEvent(null, ev1), [ev1]);

  // Anticheat: delta karakter, ambang lonjakan, payload event client, heuristik gaya.
  assert.strictEqual(estimateAddedChars("abc", "abcXYZ"), 3);
  assert.strictEqual(estimateAddedChars("abc", "abXc"), 1);
  assert.strictEqual(estimateAddedChars("abcdef", "abXYef"), 2, "replace di tengah");
  assert.strictEqual(estimateAddedChars("abc", "ac"), 0);
  const change = describeTextChange("a\n", "a\nbb\nccc");
  assert.strictEqual(change.addedChars, 6);
  assert.strictEqual(change.lineStart, 2);
  assert.strictEqual(change.lineEnd, 3);
  assert.strictEqual(change.snippet, "bb\nccc");
  assert.deepStrictEqual(describeTextChange("abc", "abc"), { addedChars: 0 });
  assert.deepStrictEqual(describeTextChange("abc", "ac"), { addedChars: 0 });
  assert.strictEqual(describeTextChange("a", "a" + "x".repeat(400)).snippet.length, 300);
  assert.strictEqual(isRapidInsertion(120, 900), true);
  assert.strictEqual(isRapidInsertion(119, 900), false);
  assert.strictEqual(isRapidInsertion(80, 500, { single: true }), true);
  assert.strictEqual(isRapidInsertion(79, 500, { single: true }), false);
  assert.strictEqual(isRapidInsertion(100, 4000, { server: true }), true);
  assert.strictEqual(isRapidInsertion(100, 4001, { server: true }), false);
  assert.strictEqual(isRapidInsertion(99, 1000, { server: true }), false);

  const eventAt = new Date("2026-12-18T01:12:00.000Z");
  assert.deepStrictEqual(makeClientIntegrityEvent({ type: "tab_hidden" }, eventAt), {
    type: "tab_hidden",
    at: "2026-12-18T01:12:00.000Z",
  });
  assert.deepStrictEqual(
    makeClientIntegrityEvent({ type: "code_paste", chars: 500 }, eventAt),
    {
      field: "code",
      chars: 500,
      type: "code_paste",
      at: "2026-12-18T01:12:00.000Z",
    }
  );
  assert.deepStrictEqual(
    makeClientIntegrityEvent(
      { type: "explanation_rapid_insert", addedChars: 150, windowMs: 400 },
      eventAt
    ),
    {
      field: "explanation",
      addedChars: 150,
      windowMs: 400,
      source: "client",
      type: "explanation_rapid_insert",
      at: "2026-12-18T01:12:00.000Z",
    }
  );
  assert.strictEqual(makeClientIntegrityEvent({ type: "code_paste", chars: 0 }, eventAt), null);
  assert.strictEqual(
    makeClientIntegrityEvent({ type: "code_paste", chars: 12.5 }, eventAt),
    null
  );
  assert.strictEqual(
    makeClientIntegrityEvent(
      { type: "code_rapid_insert", addedChars: 150, windowMs: 0 },
      eventAt
    ),
    null
  );
  assert.strictEqual(
    makeClientIntegrityEvent(
      { type: "explanation_style_flag", score: 4, reasons: ["em_dash"] },
      eventAt
    ),
    null,
    "style flag hanya boleh dibuat server"
  );
  assert.deepStrictEqual(
    makeClientIntegrityEvent(
      {
        type: "code_paste",
        chars: 18,
        questionId: "oq-1",
        lineStart: 3,
        lineEnd: 5,
        snippet: "baris 1\r\nbaris 2\u0000",
      },
      eventAt
    ),
    {
      field: "code",
      chars: 18,
      questionId: "oq-1",
      lineStart: 3,
      lineEnd: 5,
      snippet: "baris 1\nbaris 2",
      type: "code_paste",
      at: "2026-12-18T01:12:00.000Z",
    }
  );
  assert.deepStrictEqual(
    makeClientIntegrityEvent(
      {
        type: "explanation_rapid_insert",
        addedChars: 150,
        windowMs: 400,
        questionId: "oq-2",
        lineStart: 0,
        lineEnd: 2,
        snippet: "   ",
      },
      eventAt
    ),
    {
      field: "explanation",
      addedChars: 150,
      windowMs: 400,
      source: "client",
      questionId: "oq-2",
      type: "explanation_rapid_insert",
      at: "2026-12-18T01:12:00.000Z",
    }
  );

  const humanExplanation =
    "Kode ini membaca N lalu mengecek sisa bagi 2. Kalau sisanya 0, program mencetak genap. Selain itu, program mencetak ganjil.";
  const emDashOnly =
    "Program ini membaca input lalu mencetak hasilnya — logikanya sederhana dan mudah dipahami oleh siapa pun.";
  const aiLikeExplanation =
    "Pendekatan ini menggunakan operator modulo untuk menentukan apakah bilangan tersebut genap atau ganjil. Selain itu, implementasi ini memastikan efisiensi yang optimal dalam setiap kondisi. Oleh karena itu, hasil yang diperoleh sangat akurat — tidak ada kesalahan logika yang berarti. Dengan demikian, program ini dapat digunakan secara keseluruhan dengan baik.";
  assert.strictEqual(analyzeExplanationStyle(humanExplanation).flagged, false);
  assert.strictEqual(analyzeExplanationStyle(emDashOnly).flagged, false);
  const aiStyle = analyzeExplanationStyle(aiLikeExplanation);
  assert.strictEqual(aiStyle.flagged, true);
  assert.ok(aiStyle.reasons.includes("em_dash"));
  assert.ok(aiStyle.reasons.includes("formal_connectors"));
  assert.ok(aiStyle.reasons.length >= 2);
  assert.strictEqual(analyzeExplanationStyle("").flagged, false);
}

// Auto-grade kode: parsing respons review LLM.
{
  const match = parseAutoGradeReviewResponse(
    '```json\n{"verdict":"MATCH","reason":"Kode membaca input dan mencetak hasil dengan benar."}\n```'
  );
  assert.ok(match);
  assert.strictEqual(match.outputStatus, "MATCH");
  assert.strictEqual(match.codeScore, 100);
  assert.strictEqual(match.reason, "Kode membaca input dan mencetak hasil dengan benar.");

  const mismatch = parseAutoGradeReviewResponse(
    '{"verdict":"mismatch","reason":"Program tidak meminta PIN berulang."}'
  );
  assert.ok(mismatch);
  assert.strictEqual(mismatch.outputStatus, "MISMATCH");
  assert.strictEqual(mismatch.codeScore, 0);

  const unsupported = parseAutoGradeReviewResponse(
    '{"verdict":"UNSUPPORTED","reason":"Deskripsi tidak jelas."}'
  );
  assert.ok(unsupported);
  assert.strictEqual(unsupported.outputStatus, "UNSUPPORTED");
  assert.strictEqual(unsupported.codeScore, null);

  assert.strictEqual(parseAutoGradeReviewResponse("bukan json"), null);
  assert.strictEqual(parseAutoGradeReviewResponse('{"verdict":"MAYBE"}'), null);

  assert.strictEqual(needsAnswerAutoGrade({}), true);
  assert.strictEqual(
    needsAnswerAutoGrade({ outputStatus: "MATCH", autoGradeNote: null }),
    true
  );
  assert.strictEqual(
    needsAnswerAutoGrade({
      outputStatus: "MATCH",
      autoGradeNote: "Sesuai deskripsi.",
      expectedOutput: null,
    }),
    false
  );
  assert.strictEqual(
    needsAnswerAutoGrade({
      outputStatus: "MISMATCH",
      autoGradeNote: "Tidak sesuai.",
      expectedOutput: "",
    }),
    true
  );
}

// Runner Go: build-only untuk auto-grade kode.
{
  const compiled = await buildGoProgram({
    code: `package main
func main() {}
`,
  });
  assert.strictEqual(compiled.exitCode, 0);

  const failed = await buildGoProgram({
    code: `package main
func main() { nope() }
`,
  });
  assert.notStrictEqual(failed.exitCode, 0);
  assert.ok(String(failed.stderr || "").includes("nope"));
}

// Runner Go: one-shot auto-grade tetap jalan setelah refactor workspace.
{
  const result = await runGoProgram({
    code: `package main
import "fmt"
func main() {
  var n int
  fmt.Scan(&n)
  if n%2 != 0 { fmt.Println("ganjil") } else { fmt.Println("genap") }
}
`,
    stdin: "5\n",
  });
  assert.strictEqual(result.exitCode, 0);
  assert.strictEqual(result.stdout.trim(), "ganjil");
  assert.strictEqual(result.timedOut, false);
}

const waitInteractive = (promise, timeoutMs = 15000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Interactive runner test timeout")), timeoutMs)
    ),
  ]);

// Runner interaktif: prompt muncul, input dikirim bertahap, program membaca loop stdin.
{
  const events = [];
  let session;
  let sentWrong = false;
  let sentCorrect = false;
  const done = new Promise((resolve, reject) => {
    session = startInteractiveGoProgram({
      code: `package main
import "fmt"
func main() {
  var pin int
  for {
    fmt.Print("Masukkan PIN: ")
    fmt.Scan(&pin)
    if pin == 123456 {
      fmt.Println("Pin Benar!")
      break
    }
    fmt.Println("PIN Salah, coba lagi!")
  }
}
`,
      onEvent(event) {
        events.push(event);
        if (event.type === "error") reject(new Error(event.message));
        if (event.type === "output" && event.stream === "stdout") {
          if (!sentWrong && event.data.includes("Masukkan PIN:")) {
            sentWrong = true;
            assert.strictEqual(session.write("000\n"), true);
          } else if (sentWrong && !sentCorrect && event.data.includes("PIN Salah")) {
            sentCorrect = true;
            assert.strictEqual(session.write("123456\n"), true);
          }
        }
        if (event.type === "exit") resolve(event);
      },
    });
  });

  const exit = await waitInteractive(done);
  assert.strictEqual(exit.exitCode, 0);
  assert.strictEqual(exit.phase, "run");
  assert.strictEqual(exit.timedOut, false);
  assert.ok(events.some((e) => e.type === "state" && e.state === "running"));
  const stdout = events
    .filter((e) => e.type === "output" && e.stream === "stdout")
    .map((e) => e.data)
    .join("");
  assert.ok(stdout.includes("Masukkan PIN:"));
  assert.ok(stdout.includes("PIN Salah, coba lagi!"));
  assert.ok(stdout.includes("Pin Benar!"));
}

// Runner interaktif: stop menghentikan program yang menunggu input.
{
  let session;
  const events = [];
  const done = new Promise((resolve, reject) => {
    session = startInteractiveGoProgram({
      code: `package main
import "fmt"
func main() {
  var n int
  fmt.Print("menunggu")
  fmt.Scan(&n)
  fmt.Println("selesai")
}
`,
      onEvent(event) {
        events.push(event);
        if (event.type === "error") reject(new Error(event.message));
        if (event.type === "state" && event.state === "running") session.stop();
        if (event.type === "exit") resolve(event);
      },
    });
  });

  const exit = await waitInteractive(done);
  assert.strictEqual(exit.stopped, true);
  assert.strictEqual(exit.exitCode, null);
}

// Runner interaktif: idle timeout mematikan program yang tidak diberi input.
{
  const previous = process.env.ONSITE_RUNNER_IDLE_TIMEOUT_MS;
  process.env.ONSITE_RUNNER_IDLE_TIMEOUT_MS = "300";
  try {
    const events = [];
    const done = new Promise((resolve, reject) => {
      startInteractiveGoProgram({
        code: `package main
import "fmt"
func main() {
  var n int
  fmt.Scan(&n)
}
`,
        onEvent(event) {
          events.push(event);
          if (event.type === "error") reject(new Error(event.message));
          if (event.type === "exit") resolve(event);
        },
      });
    });
    const exit = await waitInteractive(done);
    assert.strictEqual(exit.idleTimedOut, true);
    assert.strictEqual(exit.stopped, false);
  } finally {
    if (previous === undefined) delete process.env.ONSITE_RUNNER_IDLE_TIMEOUT_MS;
    else process.env.ONSITE_RUNNER_IDLE_TIMEOUT_MS = previous;
  }
}

// --- Parser AI: respons tak terbaca tidak boleh menghasilkan skor tebakan ---
{
  for (const output of ["", "maaf, tidak bisa", '{"feedback":"tanpa skor"}']) {
    assert.strictEqual(parseAiGradingResponse(output).rawScore, null, JSON.stringify(output));
  }
}

// --- CSV: sel berawalan formula dinetralkan ---
{
  assert.strictEqual(csvCell("biasa"), '"biasa"');
  assert.strictEqual(csvCell(85.5), "85.5");
  assert.strictEqual(csvCell(null), "");
  assert.strictEqual(csvCell('ada "kutip", koma\ndan baris'), '"ada ""kutip"", koma\ndan baris"');
  for (const danger of ["=1+1", "+62812", "-2+3", "@SUM(A1)", "\tTab", "\rCR", `=HYPERLINK("http://x")`]) {
    assert.ok(csvCell(danger).startsWith(`"'`), `${JSON.stringify(danger)} harus diawali tanda kutip tunggal: ${csvCell(danger)}`);
  }
  assert.strictEqual(csvCell("tengah=aman"), '"tengah=aman"');
}

// --- Runner: konfigurasi production, antrean, rate limit, dan batas sumber daya ---
{
  // Production hanya boleh memakai sandbox (bwrap) atau runner nonaktif.
  assert.match(runnerConfigProblem({ NODE_ENV: "production", ONSITE_RUNNER_MODE: "local" }), /production/);
  assert.match(runnerConfigProblem({ NODE_ENV: "production", ONSITE_RUNNER_MODE: "ngawur" }), /ngawur/);
  assert.strictEqual(runnerConfigProblem({ NODE_ENV: "production", ONSITE_RUNNER_MODE: "bwrap" }), null);
  assert.strictEqual(runnerConfigProblem({ NODE_ENV: "production", ONSITE_RUNNER_MODE: "disabled" }), null);
  assert.strictEqual(runnerConfigProblem({ NODE_ENV: "development", ONSITE_RUNNER_MODE: "local" }), null);
  assert.match(runnerConfigProblem({ NODE_ENV: "production" }, "darwin"), /production/, "bawaan macOS adalah local");
  assert.strictEqual(runnerConfigProblem({ NODE_ENV: "production" }, "linux"), null, "bawaan Linux adalah bwrap");

  // Satu program lambat tidak memblokir yang lain saat concurrency > 1; antrean penuh ditolak jelas.
  const limiter = createRunLimiter({ concurrency: 2, maxQueue: 1 });
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const slow = limiter.run(() => gate.then(() => "slow"));
  assert.strictEqual(await limiter.run(async () => "fast"), "fast", "tugas cepat selesai walau yang lambat masih jalan");
  const slow2 = limiter.run(() => gate.then(() => "slow2"));
  const queued = limiter.run(async () => "queued");
  await assert.rejects(limiter.run(async () => "x"), (err) => err instanceof RunnerBusyError && /sibuk/i.test(err.message));
  release();
  assert.deepStrictEqual(await Promise.all([slow, slow2, queued]), ["slow", "slow2", "queued"]);
  assert.strictEqual(await limiter.run(async () => "pulih"), "pulih", "antrean pulih setelah kosong");

  // Concurrency 1 tetap berurutan.
  const serial = createRunLimiter({ concurrency: 1, maxQueue: 5 });
  const order = [];
  await Promise.all([1, 2, 3].map((n) => serial.run(async () => { order.push(`mulai${n}`); await new Promise((r) => setTimeout(r, 10)); order.push(`selesai${n}`); })));
  assert.deepStrictEqual(order, ["mulai1", "selesai1", "mulai2", "selesai2", "mulai3", "selesai3"]);

  // Rate limit per kunci (Percobaan).
  const rate = createAttemptRateLimiter({ max: 3, windowMs: 60000 });
  assert.deepStrictEqual([rate.hit("a"), rate.hit("a"), rate.hit("a")], [0, 0, 0]);
  assert.ok(rate.hit("a") > 0, "ke-4 diblokir");
  assert.strictEqual(rate.hit("b"), 0, "kunci lain tidak terdampak");

  // Pembungkus batas sumber daya: CPU dan ukuran berkas ditegakkan oleh shell, bukan oleh program mahasiswa.
  const spin = limitedCommand("/bin/sh", ["-c", "while :; do :; done"], { procs: 0, cpuSeconds: 1, fileBytes: 1 << 20 });
  const startedAt = Date.now();
  const spun = spawnSync(spin.command, spin.args, { timeout: 15000 });
  assert.notStrictEqual(spun.error?.code, "ETIMEDOUT", "loop CPU harus dihentikan oleh batas CPU");
  assert.ok(spun.status !== 0 && Date.now() - startedAt < 12000, `status=${spun.status} signal=${spun.signal}`);

  const tmpFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "runner-limit-")), "besar.bin");
  const fill = limitedCommand(
    "/bin/sh",
    ["-c", 'dd if=/dev/zero of="$1" bs=1048576 count=8 2>/dev/null', "sh", tmpFile],
    { procs: 0, cpuSeconds: 10, fileBytes: 1 << 20 }
  );
  const filled = spawnSync(fill.command, fill.args, { timeout: 15000 });
  assert.ok(filled.status !== 0, "penulisan melebihi batas berkas dihentikan");
  assert.ok(fs.statSync(tmpFile).size <= 1 << 20, "ukuran berkas tak melewati batas");
  fs.rmSync(path.dirname(tmpFile), { recursive: true, force: true });

  // procs > 0 seperti di production: shell pembungkus harus mendukung `ulimit -u` (dash tidak).
  const echo = limitedCommand("/bin/sh", ["-c", "echo ok"], { procs: 256, cpuSeconds: 5, fileBytes: 1 << 20 });
  const echoed = spawnSync(echo.command, echo.args, { encoding: "utf8" });
  assert.deepStrictEqual([echoed.status, echoed.stdout], [0, "ok\n"], "perintah normal berjalan utuh");
}

console.log("All unit tests passed successfully!");

// --- Sanitizer teks soal (DOMPurify): payload XSS umum dinetralkan ---
{
  const { JSDOM } = await import("jsdom");
  const { default: createDOMPurify } = await import("dompurify");
  const { sanitizeRichHtml } = await import("../src/utils/sanitizeHtml.ts");
  const purify = createDOMPurify(new JSDOM("").window);
  for (const payload of [
    '<img src=x onerror=alert(1)>',
    '<script>alert(1)</script>',
    '<svg><script>alert(1)</script></svg>',
    '<a href="javascript:alert(1)">klik</a>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<p onclick="alert(1)" style="x:expression(alert(1))">p</p>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
    '<form action=//jahat><input name=a></form>',
  ]) {
    const clean = sanitizeRichHtml(payload, purify);
    assert.ok(!/alert|<script|<img|<a\b|<iframe|<svg|<form|<input|on\w+=|style=/i.test(clean), `${payload} -> ${clean}`);
  }
  assert.strictEqual(sanitizeRichHtml('<p class="x"><b>tebal</b> <u>ok</u></p><ul><li>a</li></ul>', purify), "<p><b>tebal</b> <u>ok</u></p><ul><li>a</li></ul>");
  console.log("Sanitizer tests passed.");
}
