/**
 * Akses MySQL untuk Asesmen Onsite. Semua operasi runtime memakai pool existing.
 */
import { randomUUID } from "node:crypto";
import { getPool } from "./db.js";

const dbDate = (value) => {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace("T", " ");
};

const toIso = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  const norm = s.includes("T") ? s : `${s.replace(" ", "T")}Z`;
  const d = new Date(norm);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const parseJson = (value, fallback) => {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const numOrNull = (value) => (value === null || value === undefined ? null : Number(value));

export function newOnsiteId(prefix) {
  return `${prefix}-${randomUUID()}`;
}

function mapQuestion(row) {
  return {
    id: row.id,
    assessmentId: row.assessment_id,
    position: Number(row.position),
    prompt: row.prompt ?? "",
    language: row.language ?? "go",
    starterCode: row.starter_code ?? "",
    points: Number(row.points ?? 10),
  };
}

function mapAssessment(row, questions = []) {
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions ?? "",
    prodi: row.prodi,
    targetClasses: parseJson(row.target_classes, []),
    durationMinutes: Number(row.duration_minutes),
    joinCode: row.join_code,
    status: row.status,
    startedAt: toIso(row.started_at),
    endsAt: toIso(row.ends_at),
    createdBy: row.created_by ?? "",
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    questions,
  };
}

export function mapAttempt(row) {
  return {
    id: row.id,
    assessmentId: row.assessment_id,
    studentNim: row.student_nim,
    studentName: row.student_name ?? "",
    studentClass: row.student_class ?? "",
    prodi: row.prodi ?? "informatika",
    status: row.status,
    startedAt: toIso(row.started_at),
    lastSavedAt: toIso(row.last_saved_at),
    submittedAt: toIso(row.submitted_at),
    finalScore: numOrNull(row.final_score),
    validatedAt: toIso(row.validated_at),
    validatedBy: row.validated_by ?? null,
    integrityEvents: parseJson(row.integrity_events, []) || [],
  };
}

function mapAnswer(row) {
  return {
    id: row.id,
    attemptId: row.attempt_id,
    questionId: row.question_id,
    code: row.code ?? "",
    explanation: row.explanation ?? "",
    codeScore: numOrNull(row.code_score),
    explanationScore: numOrNull(row.explanation_score),
    feedback: row.feedback ?? "",
    updatedAt: toIso(row.updated_at),
  };
}

export async function listAssessments() {
  const pool = getPool();
  const [assessments] = await pool.query(
    "SELECT * FROM onsite_assessments ORDER BY created_at DESC, id DESC"
  );
  const [questions] = await pool.query(
    "SELECT * FROM onsite_questions ORDER BY assessment_id, position, id"
  );
  const byAssessment = new Map();
  for (const row of questions) {
    if (!byAssessment.has(row.assessment_id)) byAssessment.set(row.assessment_id, []);
    byAssessment.get(row.assessment_id).push(mapQuestion(row));
  }
  return assessments.map((row) => mapAssessment(row, byAssessment.get(row.id) || []));
}

export async function getAssessmentById(id) {
  const pool = getPool();
  const [[row]] = await pool.query("SELECT * FROM onsite_assessments WHERE id = ?", [id]);
  if (!row) return null;
  const [questions] = await pool.query(
    "SELECT * FROM onsite_questions WHERE assessment_id = ? ORDER BY position, id",
    [id]
  );
  return mapAssessment(row, questions.map(mapQuestion));
}

export async function getAssessmentByCode(code) {
  const pool = getPool();
  const [[row]] = await pool.query("SELECT * FROM onsite_assessments WHERE join_code = ?", [code]);
  if (!row) return null;
  const [questions] = await pool.query(
    "SELECT * FROM onsite_questions WHERE assessment_id = ? ORDER BY position, id",
    [row.id]
  );
  return mapAssessment(row, questions.map(mapQuestion));
}

export async function listJoinCodes() {
  const [rows] = await getPool().query("SELECT join_code FROM onsite_assessments");
  return rows.map((r) => r.join_code);
}

export async function createAssessment(data) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      `INSERT INTO onsite_assessments
       (id, title, instructions, prodi, target_classes, duration_minutes, join_code, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,'DRAFT',?,?,?)`,
      [
        data.id,
        data.title,
        data.instructions || "",
        data.prodi,
        JSON.stringify(data.targetClasses),
        data.durationMinutes,
        data.joinCode,
        data.createdBy || "",
        dbDate(data.createdAt),
        dbDate(data.createdAt),
      ]
    );
    for (const q of data.questions) {
      await conn.execute(
        `INSERT INTO onsite_questions
         (id, assessment_id, position, prompt, language, starter_code, points)
         VALUES (?,?,?,?,?,?,?)`,
        [q.id, data.id, q.position, q.prompt, q.language, q.starterCode || "", q.points]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getAssessmentById(data.id);
}

export async function updateAssessmentDraft(id, data) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[current]] = await conn.query(
      "SELECT status FROM onsite_assessments WHERE id = ? FOR UPDATE",
      [id]
    );
    if (!current) {
      const err = new Error("Asesmen tidak ditemukan.");
      err.code = "NOT_FOUND";
      throw err;
    }
    if (current.status !== "DRAFT") {
      const err = new Error("Asesmen yang sudah live atau selesai tidak dapat diedit.");
      err.code = "LOCKED";
      throw err;
    }
    await conn.execute(
      `UPDATE onsite_assessments
       SET title=?, instructions=?, prodi=?, target_classes=?, duration_minutes=?, updated_at=?
       WHERE id=?`,
      [
        data.title,
        data.instructions || "",
        data.prodi,
        JSON.stringify(data.targetClasses),
        data.durationMinutes,
        dbDate(data.updatedAt),
        id,
      ]
    );
    await conn.execute("DELETE FROM onsite_questions WHERE assessment_id = ?", [id]);
    for (const q of data.questions) {
      await conn.execute(
        `INSERT INTO onsite_questions
         (id, assessment_id, position, prompt, language, starter_code, points)
         VALUES (?,?,?,?,?,?,?)`,
        [q.id, id, q.position, q.prompt, q.language, q.starterCode || "", q.points]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getAssessmentById(id);
}

export async function deleteAssessmentDraft(id) {
  const [result] = await getPool().execute(
    "DELETE FROM onsite_assessments WHERE id = ? AND status = 'DRAFT'",
    [id]
  );
  return result.affectedRows > 0;
}

export async function updateJoinCode(id, code, updatedAt) {
  const [result] = await getPool().execute(
    "UPDATE onsite_assessments SET join_code=?, updated_at=? WHERE id=? AND status='DRAFT'",
    [code, dbDate(updatedAt), id]
  );
  return result.affectedRows > 0;
}

export async function startAssessment(id, startedAt, endsAt) {
  const [result] = await getPool().execute(
    `UPDATE onsite_assessments
     SET status='LIVE', started_at=?, ends_at=?, updated_at=?
     WHERE id=? AND status='DRAFT'`,
    [dbDate(startedAt), dbDate(endsAt), dbDate(startedAt), id]
  );
  return result.affectedRows > 0;
}

export async function extendAssessment(id, endsAt, updatedAt) {
  const [result] = await getPool().execute(
    "UPDATE onsite_assessments SET ends_at=?, updated_at=? WHERE id=? AND status='LIVE'",
    [dbDate(endsAt), dbDate(updatedAt), id]
  );
  return result.affectedRows > 0;
}

export async function closeAssessment(id, now) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.execute(
      "UPDATE onsite_assessments SET status='CLOSED', updated_at=? WHERE id=? AND status='LIVE'",
      [dbDate(now), id]
    );
    if (result.affectedRows > 0) {
      await conn.execute(
        `UPDATE onsite_attempts
         SET status='SUBMITTED', submitted_at=COALESCE(submitted_at, ?)
         WHERE assessment_id=? AND status='IN_PROGRESS'`,
        [dbDate(now), id]
      );
    }
    await conn.commit();
    return result.affectedRows > 0;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function finalizeExpiredAttempts(assessment, now = new Date()) {
  if (!assessment?.endsAt) return 0;
  if (new Date(now).getTime() < new Date(assessment.endsAt).getTime()) return 0;
  const [result] = await getPool().execute(
    `UPDATE onsite_attempts
     SET status='SUBMITTED', submitted_at=COALESCE(submitted_at, ?)
     WHERE assessment_id=? AND status='IN_PROGRESS'`,
    [dbDate(assessment.endsAt), assessment.id]
  );
  return result.affectedRows;
}

export async function getAttemptById(id) {
  const [[row]] = await getPool().query("SELECT * FROM onsite_attempts WHERE id = ?", [id]);
  return row ? mapAttempt(row) : null;
}

export async function getAttemptByStudent(assessmentId, studentNim) {
  const [[row]] = await getPool().query(
    "SELECT * FROM onsite_attempts WHERE assessment_id = ? AND student_nim = ?",
    [assessmentId, studentNim]
  );
  return row ? mapAttempt(row) : null;
}

export async function createAttemptWithAnswers(assessment, student, questions, now) {
  const pool = getPool();
  const conn = await pool.getConnection();
  const attemptId = newOnsiteId("oatt");
  try {
    await conn.beginTransaction();
    await conn.execute(
      `INSERT INTO onsite_attempts
       (id, assessment_id, student_nim, student_name, student_class, prodi, status, started_at, integrity_events)
       VALUES (?,?,?,?,?,?,'IN_PROGRESS',?,?)`,
      [
        attemptId,
        assessment.id,
        student.nim,
        student.name || "",
        student.class || "",
        assessment.prodi,
        dbDate(now),
        JSON.stringify([]),
      ]
    );
    for (const q of questions) {
      await conn.execute(
        `INSERT INTO onsite_answers (id, attempt_id, question_id, code, explanation, updated_at)
         VALUES (?,?,?,?,?,?)`,
        [newOnsiteId("oans"), attemptId, q.id, "", "", dbDate(now)]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return getAttemptById(attemptId);
}

export async function listAttemptsByAssessment(assessmentId) {
  const [rows] = await getPool().query(
    "SELECT * FROM onsite_attempts WHERE assessment_id = ? ORDER BY submitted_at DESC, student_name, student_nim",
    [assessmentId]
  );
  return rows.map(mapAttempt);
}

export async function listAnswersByAttempt(attemptId) {
  const [rows] = await getPool().query(
    "SELECT * FROM onsite_answers WHERE attempt_id = ? ORDER BY question_id",
    [attemptId]
  );
  return rows.map(mapAnswer);
}

export async function saveAnswer(attemptId, questionId, code, explanation, now) {
  const pool = getPool();
  const [result] = await pool.execute(
    `UPDATE onsite_answers SET code=?, explanation=?, updated_at=?
     WHERE attempt_id=? AND question_id=?`,
    [code, explanation, dbDate(now), attemptId, questionId]
  );
  if (result.affectedRows > 0) {
    await pool.execute(
      "UPDATE onsite_attempts SET last_saved_at=? WHERE id=?",
      [dbDate(now), attemptId]
    );
  }
  return result.affectedRows > 0;
}

export async function submitAttempt(attemptId, submittedAt) {
  const [result] = await getPool().execute(
    `UPDATE onsite_attempts
     SET status='SUBMITTED', submitted_at=COALESCE(submitted_at, ?)
     WHERE id=? AND status='IN_PROGRESS'`,
    [dbDate(submittedAt), attemptId]
  );
  return result.affectedRows > 0;
}

export async function resetAttempt(attemptId, questions, now) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      `UPDATE onsite_attempts
       SET status='IN_PROGRESS', submitted_at=NULL, final_score=NULL, validated_at=NULL,
           validated_by=NULL, last_saved_at=NULL, integrity_events=JSON_ARRAY()
       WHERE id=?`,
      [attemptId]
    );
    await conn.execute("DELETE FROM onsite_answers WHERE attempt_id = ?", [attemptId]);
    for (const q of questions) {
      await conn.execute(
        `INSERT INTO onsite_answers (id, attempt_id, question_id, code, explanation, updated_at)
         VALUES (?,?,?,?,?,?)`,
        [newOnsiteId("oans"), attemptId, q.id, "", "", dbDate(now)]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function saveIntegrityEvents(attemptId, events) {
  await getPool().execute(
    "UPDATE onsite_attempts SET integrity_events=? WHERE id=?",
    [JSON.stringify(events), attemptId]
  );
}

export async function saveReview(attemptId, answerScores, { validate, finalScore, validatedBy, now }) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const item of answerScores) {
      await conn.execute(
        `UPDATE onsite_answers
         SET code_score=?, explanation_score=?, feedback=?, updated_at=?
         WHERE id=? AND attempt_id=?`,
        [
          item.codeScore,
          item.explanationScore,
          item.feedback || "",
          dbDate(now),
          item.id,
          attemptId,
        ]
      );
    }
    if (validate) {
      await conn.execute(
        `UPDATE onsite_attempts
         SET status='VALIDATED', final_score=?, validated_at=?, validated_by=?,
             submitted_at=COALESCE(submitted_at, ?)
         WHERE id=?`,
        [finalScore, dbDate(now), validatedBy || "", dbDate(now), attemptId]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
