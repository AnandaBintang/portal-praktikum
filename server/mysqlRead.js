/**
 * Lapisan baca MySQL untuk Portal Praktikum.
 *
 * Data di MySQL sudah tervalidasi 1:1 dengan data/*.json
 * (scripts/validate_mysql_migration.js). Modul ini mengembalikan
 * bentuk objek yang sama seperti JSON agar route lama bisa berpindah
 * bertahap tanpa mengubah kontrak respons.
 *
 * Semua fungsi async dan best-effort di pemanggil: bila query gagal,
 * pemanggil boleh fallback ke readJson. Modul ini sendiri melempar
 * error agar tidak menyembunyikan kegagalan database.
 */
import { getPool } from "./db.js";

export const parseJson = (v, fallback = null) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
};

const toIso = (v) => {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
  const s = String(v);
  // DATETIME dari mysql2 dengan dateStrings: "YYYY-MM-DD HH:MM:SS" (UTC literal).
  const norm = s.includes("T") ? s : s.replace(" ", "T") + "Z";
  const d = new Date(norm);
  return isNaN(d.getTime()) ? s : d.toISOString();
};

const numOrNull = (v) => (v === null || v === undefined ? null : Number(v));

function studentFromRow(r) {
  return { nim: r.nim, name: r.name, class: r.class };
}

function assignmentFromRow(r) {
  return {
    id: r.id,
    week: Number(r.week),
    title: r.title,
    course: r.course,
    prodi: r.prodi,
    targetClasses: parseJson(r.target_classes, []),
    description: r.description ?? "",
    deadline: toIso(r.deadline),
    attachmentUrl: r.attachment_url ?? "",
    createdAt: toIso(r.created_at),
    isGroupTask: Boolean(r.is_group_task),
  };
}

/** Pengguna tanpa kredensial: hash password hanya dibaca userStore. */
export function userFromRow(r) {
  return {
    id: r.id,
    username: r.username,
    name: r.name,
    role: r.role,
    prodi: parseJson(r.prodi, null),
    assignedClasses: parseJson(r.assigned_classes, []),
    mustChangePassword: Boolean(r.must_change_password),
  };
}

export function submissionFromRow(r) {
  const out = {
    id: r.id,
    assignmentId: r.assignment_id,
    studentNim: r.student_nim,
    studentName: r.student_name,
    studentClass: r.student_class,
    prodi: r.prodi,
    submittedAt: toIso(r.submitted_at),
    fileName: r.file_name ?? "",
    filePath: r.file_path ?? "",
    fileSize: r.file_size ?? "",
    isLate: Boolean(r.is_late),
    daysLate: Number(r.days_late || 0),
    penaltyPoints: Number(r.penalty_points || 0),
    rawScore: numOrNull(r.raw_score),
    draftScore: numOrNull(r.draft_score),
    finalScore: numOrNull(r.final_score),
    feedback: r.feedback ?? "",
    isAiIndicated: Boolean(r.is_ai_indicated),
    aiIndicatedReason: r.ai_indicated_reason ?? "",
    status: r.status,
    gradedAt: toIso(r.graded_at),
    gradedBy: r.graded_by ?? "",
    extractedSnippet: r.extracted_snippet ?? "",
    isValidated: Boolean(r.is_validated),
    isResubmission: Boolean(r.is_resubmission),
    resubmittedAt: toIso(r.resubmitted_at),
    previousSubmittedAt: toIso(r.previous_submitted_at),
    previousFileName: r.previous_file_name ?? "",
    resubmissionCount: Number(r.resubmission_count || 0),
  };

  if (r.ai_status) out.aiStatus = r.ai_status;
  if (r.ai_error) out.aiError = r.ai_error;

  const rubric = parseJson(r.rubric_scores, null);
  if (rubric !== null && rubric !== undefined) out.rubricScores = rubric;

  if (r.quiz_rank !== null && r.quiz_rank !== undefined) out.quizRank = Number(r.quiz_rank);
  if (r.quiz_bonus !== null && r.quiz_bonus !== undefined) out.quizBonus = Number(r.quiz_bonus);
  if (r.quiz_bonus_by) out.quizBonusBy = r.quiz_bonus_by;
  if (r.quiz_bonus_at) out.quizBonusAt = toIso(r.quiz_bonus_at);

  if (r.quiz_base_score !== null && r.quiz_base_score !== undefined) out.quizBaseScore = Number(r.quiz_base_score);
  if (r.quiz_previous_final_score !== null && r.quiz_previous_final_score !== undefined) {
    out.quizPreviousFinalScore = Number(r.quiz_previous_final_score);
  }
  if (r.quiz_previous_is_validated !== null && r.quiz_previous_is_validated !== undefined) {
    out.quizPreviousIsValidated = Boolean(r.quiz_previous_is_validated);
  }
  if (r.quiz_previous_status) out.quizPreviousStatus = r.quiz_previous_status;
  if (r.quiz_previous_graded_at) out.quizPreviousGradedAt = toIso(r.quiz_previous_graded_at);
  if (r.quiz_previous_graded_by) out.quizPreviousGradedBy = r.quiz_previous_graded_by;
  if (r.quiz_previous_feedback) out.quizPreviousFeedback = r.quiz_previous_feedback;

  if (r.late_override_by) out.lateOverrideBy = r.late_override_by;
  if (r.late_override_at) out.lateOverrideAt = toIso(r.late_override_at);
  if (r.late_override_note) out.lateOverrideNote = r.late_override_note;

  if (r.resubmit_unlocked_at) {
    out.resubmitUnlockedBy = r.resubmit_unlocked_by ?? "";
    out.resubmitUnlockedAt = toIso(r.resubmit_unlocked_at);
  }

  if (r.regraded_at) out.regradedAt = toIso(r.regraded_at);
  if (r.regrade_model) out.regradeModel = r.regrade_model;
  if (r.regrade_rubric) out.regradeRubric = r.regrade_rubric;

  const members = parseJson(r.group_members, null);
  if (r.group_id || members) {
    if (r.group_id) out.groupId = r.group_id;
    if (members) out.groupMembers = members;
    out.isGroupLeader = Boolean(r.is_group_leader);
  }

  return out;
}

function quizFromRow(r, entryRows = []) {
  return {
    id: r.id,
    assignmentId: r.assignment_id,
    week: Number(r.week),
    studentClass: r.student_class,
    prodi: r.prodi,
    entries: entryRows.map((entry) => ({
      nim: entry.student_nim,
      behavior: entry.behavior === "free_laprak" ? "free_laprak" : "points",
      points: entry.behavior === "free_laprak" ? 0 : Number(entry.points) || 0,
    })),
    createdBy: r.created_by ?? "",
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export async function loadStudents() {
  const [rows] = await getPool().query("SELECT nim, name, class FROM students ORDER BY nim");
  return rows.map(studentFromRow);
}

export async function loadAssignments() {
  const [rows] = await getPool().query("SELECT * FROM assignments ORDER BY week, id");
  return rows.map(assignmentFromRow);
}

export async function loadUsers() {
  const [rows] = await getPool().query("SELECT * FROM users ORDER BY username");
  return rows.map(userFromRow);
}

export async function loadSubmissions() {
  const [rows] = await getPool().query("SELECT * FROM submissions ORDER BY submitted_at, id");
  return rows.map(submissionFromRow);
}

/** Submission yang cocok dengan semua filter yang diberikan (id, assignmentId, studentClass, groupId, nims). */
export async function loadSubmissionsWhere({ id, assignmentId, studentClass, groupId, nims } = {}) {
  const clauses = [];
  const params = [];
  if (id) (clauses.push("id = ?"), params.push(id));
  if (assignmentId) (clauses.push("assignment_id = ?"), params.push(assignmentId));
  if (studentClass) (clauses.push("student_class = ?"), params.push(studentClass));
  if (groupId) (clauses.push("group_id = ?"), params.push(groupId));
  if (nims) {
    if (nims.length === 0) return [];
    clauses.push(`student_nim IN (${nims.map(() => "?").join(",")})`);
    params.push(...nims);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [rows] = await getPool().query(`SELECT * FROM submissions ${where} ORDER BY submitted_at, id`, params);
  return rows.map(submissionFromRow);
}

export function loadQuizBonus(filter = {}) {
  return loadQuizBonusRows(filter);
}

async function loadQuizBonusRows({ assignmentId, studentClass } = {}) {
  const pool = getPool();
  const clauses = [];
  const params = [];
  if (assignmentId) (clauses.push("assignment_id = ?"), params.push(assignmentId));
  if (studentClass) (clauses.push("student_class = ?"), params.push(studentClass));
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [rows] = await pool.query(`SELECT * FROM quiz_bonus ${where} ORDER BY assignment_id, student_class`, params);
  if (rows.length === 0) return [];
  const [entryRows] = await pool.query(
    `SELECT * FROM quiz_bonus_entries WHERE quiz_bonus_id IN (${rows.map(() => "?").join(",")}) ORDER BY quiz_bonus_id, rank_no`,
    rows.map((r) => r.id)
  );
  const entriesByBonus = new Map();
  for (const entry of entryRows) {
    if (!entriesByBonus.has(entry.quiz_bonus_id)) entriesByBonus.set(entry.quiz_bonus_id, []);
    entriesByBonus.get(entry.quiz_bonus_id).push(entry);
  }
  return rows.map((row) => quizFromRow(row, entriesByBonus.get(row.id) || []));
}
