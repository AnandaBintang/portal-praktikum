/**
 * Validasi Laporan: satu-satunya jalur penilaian oleh pengelola, sehingga aturan wewenang,
 * kelompok, bonus quiz, dan audit sama dari kanal mana pun.
 */
import { isClassAuthorized } from "./authLogic.js";
import { findQuizReward, withQuizBonusApplied } from "./gradingLogic.js";
import { loadQuizBonus, loadSubmissionsWhere } from "./mysqlRead.js";
import * as repo from "./repo.js";
import { withSubmissionLock } from "./submissionLock.js";
import { closeTelegramRequests, draftVersion } from "./validationRequests.js";

const rejected = (status, message) => ({ ok: false, status, message });

/**
 * Sahkan nilai satu Laporan (dan kelompoknya). Berjalan di dalam kunci submission: pemanggil
 * tidak boleh sedang memegang kunci itu.
 * Kanal selain web hanya boleh Validasi pertama atas versi yang dikirim (`version`); tanpa `score`
 * Draf Nilai dipakai apa adanya.
 * Mengembalikan { ok: true, submission, groupPropagated } atau { ok: false, status, message }.
 */
export async function validateSubmission(input) {
  const { submissionIds, ...result } = await withSubmissionLock(() => apply(input));
  // Tidak ditunggu: tombol basi hanya kosmetik, kanal lain tetap menolak lewat pemeriksaan di atas.
  if (result.ok) void closeTelegramRequests(submissionIds);
  return result;
}

async function apply({ submissionId, user, channel, version, score, feedback, rubricScores, isAiIndicated, aiIndicatedReason }) {
  const found = await loadSubmissionsWhere({ id: submissionId });
  if (found.length === 0) return rejected(404, "Pengumpulan tugas tidak ditemukan!");
  // Hanya submission ini dan anggota kelompoknya yang dimuat; waktu simpan tak bergantung pada total submission.
  const submissions = found[0].groupId
    ? await loadSubmissionsWhere({ assignmentId: found[0].assignmentId, groupId: found[0].groupId })
    : found;
  const submissionsBefore = [...submissions];
  const index = submissions.findIndex((s) => s.id === submissionId);
  const prior = submissions[index];
  if (!isClassAuthorized(user, prior.studentClass)) return rejected(403, "Anda tidak berwenang menilai pengumpulan ini.");

  if (channel !== "web") {
    if (prior.isValidated) {
      const by = prior.gradedBy.replace(/ \(Tervalidasi\)$/, "");
      return rejected(409, `Laporan ini sudah divalidasi oleh ${by}. Perubahan hanya lewat dashboard.`);
    }
    if (version !== draftVersion(prior)) {
      return rejected(409, "Laporan atau Draf Nilai sudah berubah sejak pesan ini dikirim. Pakai pesan terbaru atau dashboard.");
    }
    if (score === undefined && prior.draftScore === null) return rejected(422, "Belum ada Draf Nilai. Balas dengan: NILAI: <0-100>");
    score ??= prior.draftScore;
    // Tanpa catatan, feedback draf dipakai; draf gagal hanya berisi pesan galat yang tidak boleh sampai ke mahasiswa.
    if (prior.draftScore === null) feedback ??= "";
  }

  const scoreNum = parseFloat(score);
  if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > 100) return rejected(400, "Nilai harus berada di rentang 0-100!");

  const grader = user.name || "Pengajar";

  submissions[index] = {
    ...prior,
    finalScore: scoreNum,
    isValidated: true,
    rubricScores: rubricScores !== undefined ? rubricScores : prior.rubricScores,
    feedback: feedback !== undefined ? feedback.trim() : prior.feedback,
    isAiIndicated: typeof isAiIndicated === "boolean" ? isAiIndicated : prior.isAiIndicated,
    aiIndicatedReason: aiIndicatedReason !== undefined ? aiIndicatedReason : prior.aiIndicatedReason,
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

  const action = prior.isValidated ? "regrade" : "validate";
  await repo.saveSubmissionChanges(submissionsBefore, submissions, { actor: user, action, channel });
  return { ok: true, submission: submissions[index], groupPropagated, submissionIds: submissions.map((s) => s.id) };
}
