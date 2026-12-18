/**
 * Migrasi satu arah JSON -> MySQL. Idempotent (INSERT ... ON DUPLICATE KEY UPDATE).
 * JSON TIDAK dihapus / diubah. Jalankan: node scripts/migrate_json_to_mysql.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "../server/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");

// .env sederhana (pola sama seperti server.js)
try {
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
} catch { /* abaikan */ }

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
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

async function run() {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. students
    const students = readJson("students.json");
    for (const s of students) {
      await conn.execute(
        `INSERT INTO students (nim, name, class) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE name=VALUES(name), class=VALUES(class)`,
        [str(s.nim), str(s.name), str(s.class)]
      );
    }

    // 2. assignments
    const assignments = readJson("assignments.json");
    for (const a of assignments) {
      await conn.execute(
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

    // 3. users
    const users = readJson("users.json");
    for (const u of users) {
      await conn.execute(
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

    // 4. submissions (parent dulu baru child, FK aman)
    const submissions = readJson("submissions.json");
    for (const s of submissions) {
      await conn.execute(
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

    // 5. quiz_bonus + quiz_bonus_entries (boleh kosong)
    const qb = readJson("quiz-bonus.json");
    for (const r of qb) {
      const bonusId = str(r.id);
      await conn.execute(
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
      await conn.execute("DELETE FROM quiz_bonus_entries WHERE quiz_bonus_id=?", [bonusId]);
      const entries = Array.isArray(r.entries) ? r.entries : [];
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const rank = i + 1;
        const behavior = entry.behavior === "free_laprak" ? "free_laprak" : "points";
        await conn.execute(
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

    await conn.commit();
    console.log(JSON.stringify({
      ok: true,
      students: students.length,
      assignments: assignments.length,
      users: users.length,
      submissions: submissions.length,
      quizBonus: qb.length,
    }));
  } catch (e) {
    await conn.rollback();
    console.error("MIGRATION FAILED:", e.message);
    process.exit(1);
  } finally {
    conn.release();
    await pool.end();
  }
}

run();
