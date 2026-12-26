/**
 * Akses MySQL untuk Asesmen Onsite. Semua operasi runtime memakai pool existing.
 */
import { isDeepStrictEqual } from "node:util";
import { writeAudit } from "./gradeAudit.js";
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
    promptFormat: row.prompt_format === "rich" ? "rich" : "markdown",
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
    mode: row.mode === "takehome" ? "takehome" : "onsite",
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
    expectedInput: row.expected_input ?? null,
    expectedOutput: row.expected_output ?? null,
    actualOutput: row.actual_output ?? null,
    outputStatus: row.output_status ?? null,
    autoGradeNote: row.auto_grade_note ?? null,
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
       (id, title, instructions, prodi, target_classes, mode, duration_minutes, join_code, status, ends_at, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?)`,
      [
        data.id,
        data.title,
        data.instructions || "",
        data.prodi,
        JSON.stringify(data.targetClasses),
        data.mode || "onsite",
        data.durationMinutes,
        data.joinCode,
        data.mode === "takehome" ? dbDate(data.deadlineAt) : null,
        data.createdBy || "",
        dbDate(data.createdAt),
        dbDate(data.createdAt),
      ]
    );
    for (const q of data.questions) {
      await conn.execute(
        `INSERT INTO onsite_questions
         (id, assessment_id, position, prompt, prompt_format, language, starter_code, points)
         VALUES (?,?,?,?,?,?,?,?)`,
        [
          q.id,
          data.id,
          q.position,
          q.prompt,
          q.promptFormat || "markdown",
          q.language,
          q.starterCode || "",
          q.points,
        ]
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
       SET title=?, instructions=?, prodi=?, target_classes=?, mode=?, duration_minutes=?, ends_at=?, updated_at=?
       WHERE id=?`,
      [
        data.title,
        data.instructions || "",
        data.prodi,
        JSON.stringify(data.targetClasses),
        data.mode || "onsite",
        data.durationMinutes,
        data.mode === "takehome" ? dbDate(data.deadlineAt) : null,
        dbDate(data.updatedAt),
        id,
      ]
    );
    await conn.execute("DELETE FROM onsite_questions WHERE assessment_id = ?", [id]);
    for (const q of data.questions) {
      await conn.execute(
        `INSERT INTO onsite_questions
         (id, assessment_id, position, prompt, prompt_format, language, starter_code, points)
         VALUES (?,?,?,?,?,?,?,?)`,
        [
          q.id,
          id,
          q.position,
          q.prompt,
          q.promptFormat || "markdown",
          q.language,
          q.starterCode || "",
          q.points,
        ]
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

export async function updateAssessmentMetadata(id, data, updatedAt) {
  const sets = ["title=?", "instructions=?", "updated_at=?"];
  const params = [data.title, data.instructions || "", dbDate(updatedAt)];
  if (data.deadlineAt !== undefined) {
    sets.push("ends_at=?");
    params.push(dbDate(data.deadlineAt));
  }
  params.push(id);
  const [result] = await getPool().execute(
    `UPDATE onsite_assessments SET ${sets.join(", ")} WHERE id=?`,
    params
  );
  return result.affectedRows > 0;
}

export async function deleteAssessment(id) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[current]] = await conn.query(
      "SELECT id, status FROM onsite_assessments WHERE id=? FOR UPDATE",
      [id]
    );
    if (!current) {
      await conn.rollback();
      return { deleted: false, reason: "NOT_FOUND" };
    }
    const [[countRow]] = await conn.query(
      "SELECT COUNT(*) AS total FROM onsite_attempts WHERE assessment_id=?",
      [id]
    );
    if (current.status !== "CLOSED" && Number(countRow?.total || 0) > 0) {
      await conn.rollback();
      return { deleted: false, reason: "HAS_ATTEMPTS" };
    }
    await conn.execute("DELETE FROM onsite_assessments WHERE id=?", [id]);
    await conn.commit();
    return { deleted: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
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

export async function getAttemptById(id) {
  const [[row]] = await getPool().query("SELECT * FROM onsite_attempts WHERE id = ?", [id]);
  return row ? mapAttempt(row) : null;
}

/** Hash token Percobaan (SHA-256 hex) atau null; sengaja tidak ikut mapAttempt agar tak pernah terkirim ke klien. */
export async function getAttemptTokenHash(id) {
  const [[row]] = await getPool().query("SELECT token_hash FROM onsite_attempts WHERE id = ?", [id]);
  return row?.token_hash ?? null;
}

export async function setAttemptTokenHash(id, tokenHash) {
  await getPool().execute("UPDATE onsite_attempts SET token_hash = ? WHERE id = ?", [tokenHash, id]);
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

export async function listAttemptsByStudent(studentNim) {
  const [rows] = await getPool().query(
    "SELECT * FROM onsite_attempts WHERE student_nim = ? ORDER BY COALESCE(submitted_at, started_at) DESC, id DESC",
    [studentNim]
  );
  return rows.map(mapAttempt);
}

export async function listAnswersByAttemptIds(attemptIds) {
  if (!Array.isArray(attemptIds) || attemptIds.length === 0) return [];
  const placeholders = attemptIds.map(() => "?").join(",");
  const [rows] = await getPool().query(
    `SELECT * FROM onsite_answers WHERE attempt_id IN (${placeholders}) ORDER BY attempt_id, question_id`,
    attemptIds
  );
  return rows.map(mapAnswer);
}

export async function listAnswersByAttempt(attemptId) {
  const [rows] = await getPool().query(
    "SELECT * FROM onsite_answers WHERE attempt_id = ? ORDER BY question_id",
    [attemptId]
  );
  return rows.map(mapAnswer);
}

export async function getAnswerByQuestion(attemptId, questionId) {
  const [[row]] = await getPool().query(
    "SELECT * FROM onsite_answers WHERE attempt_id = ? AND question_id = ?",
    [attemptId, questionId]
  );
  return row ? mapAnswer(row) : null;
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
       SET status='IN_PROGRESS', started_at=?, submitted_at=NULL, final_score=NULL, validated_at=NULL,
           validated_by=NULL, last_saved_at=NULL, integrity_events=JSON_ARRAY()
       WHERE id=?`,
      [dbDate(now), attemptId]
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

export async function saveAnswerOutputGrade(answerId, grade, { replaceCodeScore = false } = {}) {
  await getPool().execute(
    `UPDATE onsite_answers
     SET expected_input=?, expected_output=?, actual_output=?, output_status=?, auto_grade_note=?,
         code_score=CASE WHEN ? THEN ? ELSE COALESCE(code_score, ?) END
     WHERE id=?`,
    [
      grade.expectedInput ?? null,
      grade.expectedOutput ?? null,
      grade.actualOutput ?? null,
      grade.outputStatus ?? null,
      grade.autoGradeNote ?? null,
      replaceCodeScore ? 1 : 0,
      grade.codeScore ?? null,
      grade.codeScore ?? null,
      answerId,
    ]
  );
}

export async function saveIntegrityEvents(attemptId, events) {
  await getPool().execute(
    "UPDATE onsite_attempts SET integrity_events=? WHERE id=?",
    [JSON.stringify(events), attemptId]
  );
}

export async function saveReview(attemptId, answerScores, { validate, finalScore, validatedBy, now, actor }) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const readGrade = async () => {
      const [[attempt]] = await conn.query("SELECT student_nim, status, final_score FROM onsite_attempts WHERE id=? FOR UPDATE", [attemptId]);
      const [answers] = await conn.query("SELECT question_id, code_score, explanation_score FROM onsite_answers WHERE attempt_id=? ORDER BY question_id", [attemptId]);
      return {
        nim: attempt.student_nim,
        value: {
          status: attempt.status,
          finalScore: numOrNull(attempt.final_score),
          answers: answers.map((a) => ({ questionId: a.question_id, codeScore: numOrNull(a.code_score), explanationScore: numOrNull(a.explanation_score) })),
        },
      };
    };
    const before = await readGrade();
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
    const after = await readGrade();
    if (!isDeepStrictEqual(before.value, after.value)) {
      await writeAudit(conn, { actor, action: "onsite_review" }, { targetType: "onsite", targetId: attemptId, nim: before.nim, before: before.value, after: after.value });
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
