/**
 * Penilaian otomatis atas submission yang sudah tersimpan. Hasil AI hanya mengisi draf;
 * gagal atau tak terbaca tidak pernah menghasilkan skor tebakan.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gradeReport } from "./aiService.js";
import { clampGrade, findQuizReward, withQuizBonusApplied } from "./gradingLogic.js";
import { loadAssignments, loadQuizBonus, loadSubmissionsWhere } from "./mysqlRead.js";
import * as repo from "./repo.js";
import { storedFileName } from "./uploads.js";

const SUBMISSIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "uploads", "submissions");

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

/**
 * Nilai berkas milik submission dan simpan hasilnya. Nilai yang sudah divalidasi tidak disentuh,
 * begitu juga submission yang berkasnya diganti selagi penilaian berjalan.
 */
export async function gradeSubmissions(submissionId) {
  const [first] = await loadSharingFile(submissionId);
  if (!first) return null;
  const assignment = (await loadAssignments()).find((a) => a.id === first.assignmentId);
  const outcome = await gradeReport(
    assignment,
    { nim: first.studentNim, name: first.studentName },
    path.join(SUBMISSIONS_DIR, storedFileName(first.filePath) || ""),
    first.fileName
  );

  const current = (await loadSharingFile(submissionId)).filter((s) => s.filePath === first.filePath);
  const quizRecords = await loadQuizBonus({ assignmentId: first.assignmentId });
  await repo.saveSubmissionChanges(
    current,
    current.map((s) =>
      s.isValidated ? { ...s, aiStatus: outcome.status, aiError: outcome.error || null } : applyOutcome(s, outcome, quizRecords)
    )
  );
  return outcome;
}
