/**
 * Penilaian otomatis atas submission yang sudah tersimpan. Hasil AI hanya mengisi draf;
 * gagal atau tak terbaca tidak pernah menghasilkan skor tebakan.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gradeReport } from "./aiService.js";
import { getPool } from "./db.js";
import { SYSTEM } from "./gradeAudit.js";
import { notifyDraft } from "./notifications.js";
import { backfillFingerprints, refreshSimilarity, saveFingerprint } from "./similarity.js";
import { withSubmissionLock } from "./submissionLock.js";
import { clampGrade, findQuizReward, withQuizBonusApplied } from "./gradingLogic.js";
import { loadAssignments, loadQuizBonus, loadSubmissionsWhere } from "./mysqlRead.js";
import * as repo from "./repo.js";
import { storedFileName } from "./uploads.js";

const SUBMISSIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "uploads", "submissions");
const POLL_MS = 1000;
// Jeda antar ulangan otomatis; jumlah entri = jumlah ulangan.
const retryDelays = () =>
  (process.env.AI_RETRY_DELAYS_MS ?? "30000,120000,600000").split(",").filter(Boolean).map(Number);

/** Submission ini beserta anggota kelompok yang memakai berkas yang sama. */
async function loadSharingFile(submissionId) {
  const [row] = await loadSubmissionsWhere({ id: submissionId });
  if (!row) return [];
  if (!row.groupId) return [row];
  const group = await loadSubmissionsWhere({ assignmentId: row.assignmentId, groupId: row.groupId });
  return group.filter((s) => s.filePath === row.filePath);
}

function applyOutcome(sub, outcome, quizRecords) {
  const graded = outcome.status === "DONE";
  const next = {
    ...sub,
    aiStatus: outcome.status,
    aiError: outcome.error || null,
    rawScore: graded ? outcome.rawScore : null,
    draftScore: graded ? clampGrade(outcome.rawScore, sub.penaltyPoints) : null,
    rubricScores: outcome.rubricScores,
    feedback: outcome.feedback,
    isAiIndicated: outcome.isAiIndicated,
    aiIndicatedReason: outcome.aiIndicatedReason,
    extractedSnippet: outcome.snippet,
    gradedBy: "Draf Rekomendasi Sistem",
    quizBaseScore: undefined, // dasar bonus dihitung ulang dari draf berkas ini
  };
  // Bonus quiz yang dicatat sebelum draf ada diterapkan sekarang, dengan draf sebagai nilai dasar.
  const reward = findQuizReward(quizRecords, sub.assignmentId, sub.studentClass, sub.studentNim);
  if (!reward || (!graded && reward.behavior !== "free_laprak")) return next;
  const record = quizRecords.find((r) => r.studentClass === sub.studentClass);
  const applied = withQuizBonusApplied({ ...next, finalScore: next.draftScore }, reward, record?.createdBy || sub.quizBonusBy);
  return reward.behavior === "free_laprak"
    ? applied
    : { ...applied, feedback: `${next.feedback} Bonus Quiz Rank ${reward.rank} diterapkan otomatis.` };
}

/** Kembalikan pekerjaan ke antrean setelah jeda; false bila jatah ulangan sudah habis. */
async function scheduleRetry(filePath, error) {
  const [[row]] = await getPool().query("SELECT MAX(ai_attempts) AS attempts FROM submissions WHERE file_path = ?", [filePath]);
  const delay = retryDelays()[row.attempts];
  if (delay === undefined) return false;
  await getPool().query(
    `UPDATE submissions SET ai_status = 'QUEUED', ai_error = ?, ai_attempts = ai_attempts + 1,
       ai_next_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? MICROSECOND)
     WHERE file_path = ? AND ai_status = 'GRADING'`,
    [String(error).slice(0, 500), delay * 1000, filePath]
  );
  return true;
}

/**
 * Nilai berkas milik submission dan simpan hasilnya. Nilai yang sudah divalidasi tidak disentuh,
 * begitu juga submission yang berkasnya diganti selagi penilaian berjalan.
 */
async function gradeSubmission(submissionId) {
  const [first] = await loadSharingFile(submissionId);
  if (!first) return;
  const assignment = (await loadAssignments()).find((a) => a.id === first.assignmentId);
  const outcome = await gradeReport(
    assignment,
    { nim: first.studentNim, name: first.studentName },
    path.join(SUBMISSIONS_DIR, storedFileName(first.filePath) || ""),
    first.fileName
  );
  if (outcome.text) await saveFingerprint(first.filePath, first.assignmentId, outcome.text);
  if (outcome.status === "FAILED" && (await scheduleRetry(first.filePath, outcome.error))) return;

  await notifyDraft(await withSubmissionLock(() => storeOutcome(submissionId, first, outcome)));
}

/** Tulis hasil ke baris yang masih memakai berkas yang dinilai, dibaca ulang di dalam kunci. */
async function storeOutcome(submissionId, first, outcome) {
  const current = (await loadSharingFile(submissionId)).filter((s) => s.filePath === first.filePath);
  const quizRecords = await loadQuizBonus({ assignmentId: first.assignmentId });
  const saved = current.map((s) =>
    s.isValidated ? { ...s, aiStatus: outcome.status, aiError: outcome.error || null } : applyOutcome(s, outcome, quizRecords)
  );
  // penilaian otomatis hanya mengubah nilai resmi lewat bonus quiz
  await repo.saveSubmissionChanges(current, saved, { ...SYSTEM, action: "quiz_bonus" });
  return saved;
}

/** Ambil satu pekerjaan jatuh tempo (seluruh baris yang berbagi berkas) dan tandai sedang dinilai. */
async function claimNext() {
  const [[job]] = await getPool().query(
    `SELECT id, file_path FROM submissions
     WHERE ai_status = 'QUEUED' AND (ai_next_at IS NULL OR ai_next_at <= UTC_TIMESTAMP(3))
     ORDER BY submitted_at, id LIMIT 1`
  );
  if (!job) return null;
  await getPool().query("UPDATE submissions SET ai_status = 'GRADING' WHERE file_path = ? AND ai_status = 'QUEUED'", [job.file_path]);
  return job;
}

// ponytail: satu worker, satu pekerjaan sekaligus, untuk satu proses server; banyak instance butuh klaim berbasis lock.
let draining = false;
let backfilled = false;
function wake() {
  if (draining) return;
  draining = true;
  (async () => {
    // Hanya worker ini yang menandai GRADING: baris yang masih GRADING saat antrean diam berarti terputus
    // (restart atau database sempat putus), jadi dikembalikan.
    await getPool().query("UPDATE submissions SET ai_status = 'QUEUED' WHERE ai_status = 'GRADING'");
    for (let job = await claimNext(); job; job = await claimNext()) {
      try {
        await gradeSubmission(job.id);
      } catch (err) {
        console.error("Penilaian otomatis gagal:", err);
        const reason = "Penilaian otomatis gagal diproses.";
        if (!(await scheduleRetry(job.file_path, reason))) {
          await getPool().query("UPDATE submissions SET ai_status = 'FAILED', ai_error = ? WHERE file_path = ? AND ai_status = 'GRADING'", [reason, job.file_path]);
          await notifyDraft((await loadSharingFile(job.id)).filter((s) => s.filePath === job.file_path));
        }
      }
    }
    if (!backfilled) {
      await backfillFingerprints(SUBMISSIONS_DIR);
      backfilled = true;
    }
    await refreshSimilarity(); // setelah antrean kosong
  })()
    .catch((err) => console.error("Antrean penilaian:", err.message))
    .finally(() => (draining = false));
}

/** Masukkan (ulang) submission ke antrean dengan jatah ulangan penuh. */
export async function enqueueGrading(ids) {
  await getPool().query("UPDATE submissions SET ai_status = 'QUEUED', ai_attempts = 0, ai_next_at = NULL WHERE id IN (?)", [ids]);
  wake();
}

/** Layani antrean, termasuk pekerjaan yang terputus saat server mati. */
export function startGradingWorker() {
  setInterval(wake, POLL_MS).unref();
  wake();
}
