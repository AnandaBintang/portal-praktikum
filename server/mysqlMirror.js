/**
 * Mirror JSON -> MySQL (dual-write).
 *
 * Dipanggil dari writeJson. Mirror sekarang di-await oleh writeJson
 * (lihat server.js) supaya respons request hanya dikirim setelah
 * MySQL selesai menulis — bukan lagi fire-and-forget. Bila mirror
 * gagal, error tetap dilempar ke pemanggil; writeJson yang gagal
 * mirror tidak lagi diam-diam dianggap sukses.
 */
import { getPool } from "./db.js";

const dt = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace("T", " ");
};
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
const bool = (v) => (v ? 1 : 0);
const str = (v) => (v === null || v === undefined ? "" : String(v));
const jstr = (v) => (v === null || v === undefined ? null : JSON.stringify(v));

async function deleteStaleIds(pool, table, keyCol, keepIds) {
  const [rows] = await pool.query(`SELECT \`${keyCol}\` AS k FROM \`${table}\``);
  const keep = new Set((keepIds || []).map((v) => String(v)));
  const stale = rows.map((r) => String(r.k)).filter((k) => !keep.has(k));
  for (const k of stale) {
    await pool.execute(`DELETE FROM \`${table}\` WHERE \`${keyCol}\` = ?`, [k]);
  }
  return stale;
}

async function mirrorStudents(rows) {
  const pool = getPool();
  // Student yatim hanya boleh hilang bila tidak lagi dirujuk submission;
  // submission JSON adalah kebenaran untuk relasi itu pada tahap transisi.
  const [dbRows] = await pool.query("SELECT nim FROM students");
  const keepNims = new Set(rows.map((s) => String(s.nim)));
  for (const r of dbRows) {
    if (keepNims.has(String(r.nim))) continue;
    const [[ref]] = await pool.query("SELECT COUNT(*) c FROM submissions WHERE student_nim = ?", [r.nim]);
    if (Number(ref.c) > 0) {
      console.warn(`MySQL mirror: student yatim ${r.nim} dibiarkan (masih dirujuk ${ref.c} submissions)`);
      continue;
    }
    await pool.execute("DELETE FROM students WHERE nim = ?", [r.nim]);
  }
  for (const s of rows) {
    await pool.execute(
      `INSERT INTO students (nim, name, class) VALUES (?,?,?)
       ON DUPLICATE KEY UPDATE name=VALUES(name), class=VALUES(class)`,
      [str(s.nim), str(s.name), str(s.class)]
    );
  }
}

async function mirrorAssignments(rows) {
  const pool = getPool();
  // Assignment yatim hanya dihapus bila tidak lagi dirujuk submissions/quiz.
  const [dbRows] = await pool.query("SELECT id FROM assignments");
  const keepIds = new Set(rows.map((a) => String(a.id)));
  for (const r of dbRows) {
    if (keepIds.has(String(r.id))) continue;
    const [[subRef]] = await pool.query("SELECT COUNT(*) c FROM submissions WHERE assignment_id = ?", [r.id]);
    const [[quizRef]] = await pool.query("SELECT COUNT(*) c FROM quiz_bonus WHERE assignment_id = ?", [r.id]);
    if (Number(subRef.c) > 0 || Number(quizRef.c) > 0) {
      console.warn(`MySQL mirror: assignment yatim ${r.id} dibiarkan (submissions=${subRef.c}, quiz=${quizRef.c})`);
      continue;
    }
    await pool.execute("DELETE FROM assignments WHERE id = ?", [r.id]);
  }
  for (const a of rows) {
    await pool.execute(
      `INSERT INTO assignments (id, week, title, course, prodi, target_classes, description, deadline, attachment_url, created_at, is_group_task)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE week=VALUES(week), title=VALUES(title), course=VALUES(course),
         prodi=VALUES(prodi), target_classes=VALUES(target_classes), description=VALUES(description),
         deadline=VALUES(deadline), attachment_url=VALUES(attachment_url), created_at=VALUES(created_at),
         is_group_task=VALUES(is_group_task)`,
      [
        str(a.id), Number(a.week) || 1, str(a.title), str(a.course),
        str(a.prodi || "informatika"), jstr(a.targetClasses), str(a.description),
        dt(a.deadline), str(a.attachmentUrl || ""), dt(a.createdAt),
        a.isGroupTask ? 1 : 0,
      ]
    );
  }
}

async function mirrorUsers(rows) {
  const pool = getPool();
  await deleteStaleIds(pool, "users", "username", rows.map((u) => u.username));
  for (const u of rows) {
    await pool.execute(
      `INSERT INTO users (id, username, password, name, role, prodi, assigned_classes)
       VALUES (?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE password=VALUES(password), name=VALUES(name), role=VALUES(role),
         prodi=VALUES(prodi), assigned_classes=VALUES(assigned_classes)`,
      [
        str(u.id), str(u.username), str(u.password), str(u.name),
        str(u.role || "asprak"), jstr(u.prodi), jstr(u.assignedClasses),
      ]
    );
  }
}

async function mirrorSubmissions(rows) {
  const pool = getPool();
  await deleteStaleIds(pool, "submissions", "id", rows.map((s) => s.id));
  for (const s of rows) {
    await pool.execute(
      `INSERT INTO submissions (id, assignment_id, student_nim, student_name, student_class, prodi,
         submitted_at, file_name, file_path, file_size, is_late, days_late, penalty_points,
         raw_score, draft_score, final_score, rubric_scores, feedback, is_ai_indicated,
         ai_indicated_reason, status, graded_at, graded_by, extracted_snippet, is_validated,
         is_resubmission, resubmitted_at, previous_submitted_at, previous_file_name,
         resubmission_count, quiz_rank, quiz_bonus, quiz_bonus_by, quiz_bonus_at,
         quiz_base_score, quiz_previous_final_score, quiz_previous_is_validated,
         quiz_previous_status, quiz_previous_graded_at, quiz_previous_graded_by,
         quiz_previous_feedback, late_override_by, late_override_at, late_override_note,
         regraded_at, regrade_model, regrade_rubric,
         group_id, group_members, is_group_leader)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE assignment_id=VALUES(assignment_id), student_nim=VALUES(student_nim),
         student_name=VALUES(student_name), student_class=VALUES(student_class), prodi=VALUES(prodi),
         submitted_at=VALUES(submitted_at), file_name=VALUES(file_name), file_path=VALUES(file_path),
         file_size=VALUES(file_size), is_late=VALUES(is_late), days_late=VALUES(days_late),
         penalty_points=VALUES(penalty_points), raw_score=VALUES(raw_score), draft_score=VALUES(draft_score),
         final_score=VALUES(final_score), rubric_scores=VALUES(rubric_scores), feedback=VALUES(feedback),
         is_ai_indicated=VALUES(is_ai_indicated), ai_indicated_reason=VALUES(ai_indicated_reason),
         status=VALUES(status), graded_at=VALUES(graded_at), graded_by=VALUES(graded_by),
         extracted_snippet=VALUES(extracted_snippet), is_validated=VALUES(is_validated),
         is_resubmission=VALUES(is_resubmission), resubmitted_at=VALUES(resubmitted_at),
         previous_submitted_at=VALUES(previous_submitted_at), previous_file_name=VALUES(previous_file_name),
         resubmission_count=VALUES(resubmission_count), quiz_rank=VALUES(quiz_rank),
         quiz_bonus=VALUES(quiz_bonus), quiz_bonus_by=VALUES(quiz_bonus_by), quiz_bonus_at=VALUES(quiz_bonus_at),
         quiz_base_score=VALUES(quiz_base_score), quiz_previous_final_score=VALUES(quiz_previous_final_score),
         quiz_previous_is_validated=VALUES(quiz_previous_is_validated), quiz_previous_status=VALUES(quiz_previous_status),
         quiz_previous_graded_at=VALUES(quiz_previous_graded_at), quiz_previous_graded_by=VALUES(quiz_previous_graded_by),
         quiz_previous_feedback=VALUES(quiz_previous_feedback), late_override_by=VALUES(late_override_by),
         late_override_at=VALUES(late_override_at), late_override_note=VALUES(late_override_note),
         regraded_at=VALUES(regraded_at), regrade_model=VALUES(regrade_model), regrade_rubric=VALUES(regrade_rubric),
         group_id=VALUES(group_id), group_members=VALUES(group_members), is_group_leader=VALUES(is_group_leader)`,
      [
        str(s.id), str(s.assignmentId), str(s.studentNim), str(s.studentName),
        str(s.studentClass), str(s.prodi || "informatika"), dt(s.submittedAt),
        str(s.fileName || ""), str(s.filePath || ""), str(s.fileSize || ""),
        bool(s.isLate), Number(s.daysLate) || 0, Number(s.penaltyPoints) || 0,
        num(s.rawScore), num(s.draftScore), num(s.finalScore), jstr(s.rubricScores),
        s.feedback ?? null, bool(s.isAiIndicated), s.aiIndicatedReason ?? null,
        str(s.status || "PENDING_REVIEW"), dt(s.gradedAt), str(s.gradedBy || ""),
        s.extractedSnippet ?? null, bool(s.isValidated), bool(s.isResubmission),
        dt(s.resubmittedAt), dt(s.previousSubmittedAt), str(s.previousFileName || ""),
        Number(s.resubmissionCount) || 0,
        s.quizRank ?? null, s.quizBonus ?? null,
        s.quizBonusBy ?? null, dt(s.quizBonusAt),
        num(s.quizBaseScore), num(s.quizPreviousFinalScore),
        s.quizPreviousIsValidated === undefined ? null : (s.quizPreviousIsValidated ? 1 : 0),
        s.quizPreviousStatus ?? null, dt(s.quizPreviousGradedAt),
        s.quizPreviousGradedBy ?? null, s.quizPreviousFeedback ?? null,
        s.lateOverrideBy ?? null, dt(s.lateOverrideAt), s.lateOverrideNote ?? null,
        dt(s.regradedAt), s.regradeModel ?? null, s.regradeRubric ?? null,
        s.groupId ?? null, jstr(s.groupMembers), s.isGroupLeader ? 1 : 0,
      ]
    );
  }
}

async function mirrorQuizBonus(rows) {
  const pool = getPool();
  await deleteStaleIds(pool, "quiz_bonus", "id", rows.map((r) => r.id));
  for (const r of rows) {
    const bonusId = str(r.id);
    await pool.execute(
      `INSERT INTO quiz_bonus (id, assignment_id, week, student_class, prodi,
         created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE week=VALUES(week), student_class=VALUES(student_class),
         prodi=VALUES(prodi), created_by=VALUES(created_by), updated_at=VALUES(updated_at)`,
      [
        bonusId, str(r.assignmentId), Number(r.week) || 1, str(r.studentClass),
        str(r.prodi || "informatika"), str(r.createdBy || ""), dt(r.createdAt), dt(r.updatedAt),
      ]
    );
    await pool.execute("DELETE FROM quiz_bonus_entries WHERE quiz_bonus_id=?", [bonusId]);
    const entries = Array.isArray(r.entries) ? r.entries : [];
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const rank = i + 1;
      const behavior = entry.behavior === "free_laprak" ? "free_laprak" : "points";
      await pool.execute(
        `INSERT INTO quiz_bonus_entries
         (id, quiz_bonus_id, rank_no, student_nim, behavior, points)
         VALUES (?,?,?,?,?,?)`,
        [
          `${bonusId}-r${rank}`, bonusId, rank, str(entry.nim), behavior,
          behavior === "points" ? Number(entry.points) || 0 : null,
        ]
      );
    }
  }
}

/**
 * Dipanggil setelah writeJson sukses menulis file.
 * Mengembalikan Promise yang selesai hanya setelah upsert MySQL selesai,
 * sehingga pemanggil dapat menunggu konfirmasi tulis sebelum merespons.
 */
export async function mirrorToMysql(fileName, data) {
  if (!Array.isArray(data)) return;
  if (fileName === "students.json") await mirrorStudents(data);
  else if (fileName === "assignments.json") await mirrorAssignments(data);
  else if (fileName === "users.json") await mirrorUsers(data);
  else if (fileName === "quiz-bonus.json") await mirrorQuizBonus(data);
  else if (fileName === "submissions.json") await mirrorSubmissions(data);
}
