/**
 * Business logic for grading calculations, penalties, and AI prompt building.
 */

export function isAllowedSubmissionFile(file) {
  const name = String(file?.originalname || "").toLowerCase();
  const mime = String(file?.mimetype || "").toLowerCase();
  return (name.endsWith(".pdf") && ["application/pdf", "application/octet-stream"].includes(mime)) ||
    (name.endsWith(".zip") && ["application/zip", "application/x-zip-compressed", "application/octet-stream"].includes(mime));
}

/**
 * Deteksi respons model yang terpotong karena menyentuh batas max_tokens.
 * Respons seperti ini tidak boleh dipakai sebagai nilai akhir karena JSON
 * penilaian bisa tidak lengkap.
 */
export function isTruncatedAiResponse(choice) {
  return choice?.finish_reason === "length";
}

export function calculateLatePenalty(submittedAtISO, deadlineISO) {
  const subDate = new Date(submittedAtISO);
  const deadDate = new Date(deadlineISO);

  if (isNaN(subDate.getTime()) || isNaN(deadDate.getTime())) {
    return { isLate: false, daysLate: 0, penaltyPoints: 0 };
  }

  const diffMs = subDate.getTime() - deadDate.getTime();
  if (diffMs <= 0) {
    return { isLate: false, daysLate: 0, penaltyPoints: 0 };
  }

  // Calculate days late (ceiling)
  const msInDay = 1000 * 60 * 60 * 24;
  const daysLate = Math.ceil(diffMs / msInDay);
  const penaltyPoints = daysLate * 5;

  return { isLate: true, daysLate, penaltyPoints };
}

/**
 * Hapus penalti keterlambatan secara manual oleh pengajar.
 * Draf nilai dihitung ulang dari rawScore tanpa potongan, sedangkan nilai final
 * yang sudah divalidasi tidak boleh berubah diam-diam.
 */
export function clearLatePenalty(submission) {
  if (!submission || typeof submission !== "object") return submission;

  const rawScore = Number(submission.rawScore);
  const hasRawScore = Number.isFinite(rawScore) && rawScore > 0;

  return {
    ...submission,
    isLate: false,
    daysLate: 0,
    penaltyPoints: 0,
    draftScore: submission.isValidated
      ? submission.draftScore ?? null
      : hasRawScore
      ? clampGrade(rawScore, 0)
      : submission.draftScore ?? null,
  };
}

/**
 * Clamp final score after late penalty deduction.
 * If student submitted, threshold floor is 2 (2/100).
 * Maximum is 100.
 */
export function clampGrade(rawScore, penaltyPoints = 0) {
  const computed = rawScore - penaltyPoints;
  // Floor threshold is 2/100 for any submission that was turned in
  if (computed < 2) return 2;
  if (computed > 100) return 100;
  return Math.round(computed * 10) / 10;
}

/**
 * 2026 Rubric calculation for Sistem Basis Data (S1 Bisnis Digital)
 * Formula: (Struktur * 10%) + (Guided * 30%) + (Unguided * 30%) + (Analisis * 20%) + (Kreativitas * 10%)
 */
export function calculateRubricGrade(scores) {
  if (!scores || typeof scores !== "object") return 0;
  const s = Math.max(0, Math.min(100, Number(scores.strukturLaporan) || 0));
  const g = Math.max(0, Math.min(100, Number(scores.tugasGuided) || 0));
  const u = Math.max(0, Math.min(100, Number(scores.tugasUnguided) || 0));
  const a = Math.max(0, Math.min(100, Number(scores.analisisPemahaman) || 0));
  const k = Math.max(0, Math.min(100, Number(scores.kreativitasInisiatif) || 0));

  const total = s * 0.10 + g * 0.30 + u * 0.30 + a * 0.20 + k * 0.10;
  return Math.round(total * 10) / 10;
}

/**
 * 2026 Rubric classification
 */
export function getGradeClassification(score) {
  const num = Number(score) || 0;
  if (num >= 86) {
    return { label: "Sangat Baik", grade: "A", color: "emerald", isRemidi: false };
  }
  if (num >= 71) {
    return { label: "Baik", grade: "B", color: "blue", isRemidi: false };
  }
  if (num >= 60) {
    return { label: "Cukup", grade: "C", color: "amber", isRemidi: false };
  }
  return { label: "Kurang (Wajib Remidi)", grade: "E", color: "rose", isRemidi: true };
}

/**
 * Official Informatika Rubric classification
 * 90-100: Lengkap, terstruktur, jawaban benar, punya pemahaman flow
 * 80-89: Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow
 * 65-79: Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow
 * <65: Jawaban salah, tidak lengkap, tidak ada pemahaman flow (Wajib Remidi)
 */
export function getInformatikaClassification(score) {
  const num = Number(score) || 0;
  if (num >= 90) {
    return {
      tier: "90-100",
      label: "Lengkap & Benar",
      grade: "A",
      color: "emerald",
      desc: "Lengkap, terstruktur, jawaban benar, punya pemahaman flow",
      isRemidi: false,
    };
  }
  if (num >= 80) {
    return {
      tier: "80-89",
      label: "Kurang Lengkap, Terstruktur",
      grade: "B",
      color: "blue",
      desc: "Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow",
      isRemidi: false,
    };
  }
  if (num >= 65) {
    return {
      tier: "65-79",
      label: "Kurang Lengkap, Ada Pemahaman Flow",
      grade: "C",
      color: "amber",
      desc: "Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow",
      isRemidi: false,
    };
  }
  return {
    tier: "<65",
    label: "Kurang (Wajib Remidi)",
    grade: "E",
    color: "rose",
    desc: "Jawaban salah, tidak lengkap, tidak ada pemahaman flow",
    isRemidi: true,
  };
}

export const QUIZ_BONUS_BEHAVIORS = new Set(["free_laprak", "points"]);
export const MAX_QUIZ_BONUS_ENTRIES = 50;

/**
 * Normalisasi record bonus quiz menjadi daftar peringkat berurutan.
 */
export function normalizeQuizBonusEntries(record) {
  const raw = Array.isArray(record?.entries) ? record.entries : [];
  return raw
    .map((entry) => ({
      nim: String(entry?.nim || "").trim(),
      behavior: entry?.behavior === "free_laprak" ? "free_laprak" : "points",
      points:
        entry?.behavior === "free_laprak"
          ? 0
          : Math.max(0, Number(entry?.points) || 0),
    }))
    .filter((entry) => entry.nim)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

/**
 * Terapkan reward bonus quiz ke nilai akhir.
 * Free laprak = 100; +poin dihitung dari nilai akhir, mentok 100.
 */
export function applyQuizBonus(finalScore, reward) {
  const base = Number(finalScore) || 0;
  if (reward?.behavior === "free_laprak") return { score: 100, bonus: 0 };
  if (reward?.behavior === "points") {
    const points = Number(reward.points);
    if (Number.isFinite(points) && points > 0) {
      return { score: Math.min(100, base + points), bonus: points };
    }
  }
  return { score: base, bonus: 0 };
}

/**
 * Terapkan ulang bonus quiz ke submission; entri kosong boleh dilewati,
 * tapi NIM tidak boleh duplikat dan harus milik kelas yang sama.
 */
export function reconcileQuizBonusSubmissions(submissions, assignmentId, studentClass, record, students = [], now = new Date().toISOString()) {
  const entries = normalizeQuizBonusEntries(record);
  const ranked = new Map(entries.map((entry) => [entry.nim, entry]));
  const rows = [];
  const handled = new Set();
  for (const source of submissions || []) {
    if (source.assignmentId !== assignmentId || source.studentClass !== studentClass) {
      rows.push(source);
      continue;
    }
    const nim = String(source.studentNim || "").trim();
    const oldRank = Number(source.quizRank) || 0;
    const auto = Boolean(source.quizAutoSubmission);
    const reward = ranked.get(nim) || null;
    const nextRank = reward?.rank || 0;
    if (!oldRank && !auto && !nextRank) {
      rows.push(source);
      continue;
    }
    if (nextRank) handled.add(nim);
    if (auto && !nextRank) continue;

    // Nilai yang sudah divalidasi pengajar mengalahkan draf sistem sebagai dasar bonus.
    const validated = !oldRank && source.isValidated ? source.finalScore : null;
    const base = source.quizBaseScore ?? validated ?? source.draftScore ?? source.rawScore ?? (oldRank ? null : source.finalScore);
    const baseScore = Number(base ?? 0);
    const restored = oldRank || auto
      ? {
          ...source,
          finalScore: source.quizPreviousFinalScore ?? (source.isValidated ? (source.draftScore ?? null) : null),
          isValidated: source.quizPreviousIsValidated ?? source.isValidated,
          status: source.quizPreviousStatus ?? source.status,
          gradedAt: source.quizPreviousGradedAt ?? source.gradedAt,
          gradedBy: source.quizPreviousGradedBy ?? source.gradedBy,
          feedback: source.quizPreviousFeedback ?? source.feedback,
        }
      : { ...source };
    for (const key of ["quizRank", "quizBonus", "quizBonusBy", "quizBonusAt", "quizAutoSubmission", "quizBaseScore", "quizPreviousFinalScore", "quizPreviousIsValidated", "quizPreviousStatus", "quizPreviousGradedAt", "quizPreviousGradedBy", "quizPreviousFeedback"]) delete restored[key];
    // Belum ada draf maupun nilai: bonus poin menunggu penilaian, bukan menjadi nilai akhir.
    if (!nextRank || (base == null && reward.behavior !== "free_laprak")) {
      rows.push(restored);
      continue;
    }
    const result = applyQuizBonus(baseScore, reward);
    const freeLaprak = reward.behavior === "free_laprak";
    rows.push({
      ...restored,
      finalScore: result.score,
      isValidated: true,
      status: "VALIDATED",
      gradedAt: now,
      gradedBy: `${record?.createdBy || "Pengajar"} (Quiz Rank ${nextRank}${freeLaprak ? " - Bebas Laprak" : ` +${result.bonus}`})`,
      feedback: freeLaprak
        ? `Peringkat ${nextRank} Quizizz mingguan: bebas laporan praktikum, nilai otomatis 100.`
        : `Peringkat ${nextRank} Quizizz mingguan: bonus +${result.bonus} dari nilai akhir (maks 100).`,
      quizRank: nextRank,
      quizBonus: result.bonus,
      quizBonusBy: record?.createdBy || "Pengajar",
      quizBonusAt: now,
      quizBaseScore: baseScore,
      quizPreviousFinalScore: restored.finalScore,
      quizPreviousIsValidated: restored.isValidated,
      quizPreviousStatus: restored.status,
      quizPreviousGradedAt: restored.gradedAt,
      quizPreviousGradedBy: restored.gradedBy,
      quizPreviousFeedback: restored.feedback,
    });
  }

  // Setiap peringkat ber-behavior bebas laprak berhak dapat record otomatis tanpa upload.
  for (const reward of entries) {
    if (reward.behavior !== "free_laprak" || handled.has(reward.nim)) continue;
    const student = (students || []).find((s) => String(s.nim).trim() === reward.nim);
    if (!student) continue;
    rows.push({
      id: `quiz-${assignmentId}-${studentClass}-${reward.nim}`,
      assignmentId,
      studentClass,
      studentNim: reward.nim,
      studentName: student.name,
      prodi: record?.prodi,
      submittedAt: now,
      fileName: "",
      filePath: "",
      fileSize: "",
      isLate: false,
      daysLate: 0,
      penaltyPoints: 0,
      rawScore: 100,
      draftScore: 100,
      finalScore: 100,
      isValidated: true,
      status: "VALIDATED",
      gradedAt: now,
      gradedBy: `${record?.createdBy || "Pengajar"} (Quiz Rank ${reward.rank} - Bebas Laprak)`,
      feedback: `Peringkat ${reward.rank} Quizizz mingguan: bebas laporan praktikum, nilai otomatis 100.`,
      isAiIndicated: false,
      aiIndicatedReason: "",
      extractedSnippet: "",
      isResubmission: false,
      resubmissionCount: 0,
      quizRank: reward.rank,
      quizBonus: 0,
      quizBonusBy: record?.createdBy || "Pengajar",
      quizBonusAt: now,
      quizAutoSubmission: true,
      quizBaseScore: 100,
      quizPreviousFinalScore: null,
      quizPreviousIsValidated: false,
      quizPreviousStatus: null,
    });
  }
  return rows;
}

export function validateQuizBonusInput(input, students) {
  const assignmentId = String(input?.assignmentId || "").trim();
  const studentClass = String(input?.studentClass || "").trim();
  if (!assignmentId) return { ok: false, message: "Tugas pekanan wajib dipilih." };
  if (!studentClass) return { ok: false, message: "Kelas wajib dipilih." };

  const rawEntries = Array.isArray(input?.entries) ? input.entries : [];
  if (rawEntries.length > MAX_QUIZ_BONUS_ENTRIES) {
    return { ok: false, message: `Maksimal ${MAX_QUIZ_BONUS_ENTRIES} peringkat bonus quiz.` };
  }

  const entries = [];
  for (const raw of rawEntries) {
    const nim = String(raw?.nim || "").trim();
    if (!nim) continue;
    const behavior = String(raw?.behavior || "").trim();
    if (!QUIZ_BONUS_BEHAVIORS.has(behavior)) {
      return { ok: false, message: `Behavior peringkat ${entries.length + 1} tidak valid.` };
    }
    let points = 0;
    if (behavior === "points") {
      const value = Number(raw?.points);
      if (!Number.isInteger(value) || value < 1 || value > 100) {
        return {
          ok: false,
          message: `Poin peringkat ${entries.length + 1} harus bilangan bulat 1-100.`,
        };
      }
      points = value;
    }
    entries.push({ nim, behavior, points });
  }

  if (entries.length === 0) return { ok: false, message: "Minimal satu peringkat wajib diisi." };

  const nims = entries.map((entry) => entry.nim);
  if (new Set(nims).size !== nims.length) {
    return { ok: false, message: "Satu mahasiswa tidak boleh memegang dua peringkat." };
  }

  for (const nim of nims) {
    const std = (students || []).find((s) => String(s.nim).trim() === nim);
    if (!std) return { ok: false, message: `NIM ${nim} tidak terdaftar sebagai mahasiswa.` };
    if (String(std.class).trim() !== studentClass) {
      return { ok: false, message: `NIM ${nim} bukan mahasiswa kelas ${studentClass}.` };
    }
  }

  return { ok: true, entries };
}

/**
 * Validasi anggota kelompok (min 2 orang total, satu kelas, tugas grup).
 * leaderNim = perwakilan pengupload. memberNims = NIM tambahan di luar ketua.
 * Ketua yang ikut terpilih di anggota dikeluarkan otomatis (bukan error).
 */
export function validateGroupMembers(input, students) {
  const assignmentId = String(input?.assignmentId || "").trim();
  const leaderNim = String(input?.leaderNim || "").trim();
  if (!assignmentId) return { ok: false, message: "Tugas pekanan wajib dipilih." };
  if (!leaderNim) return { ok: false, message: "Perwakilan kelompok wajib dipilih." };
  if (!input?.isGroupTask) {
    return { ok: false, message: "Tugas ini bukan tugas kelompok." };
  }

  const leader = (students || []).find((s) => String(s.nim).trim() === leaderNim);
  if (!leader) return { ok: false, message: `NIM ${leaderNim} tidak terdaftar sebagai mahasiswa.` };
  const leaderClass = String(leader.class).trim();

  const seen = new Set([leaderNim]);
  const members = [leaderNim];
  for (const raw of input?.memberNims || []) {
    const nim = String(raw || "").trim();
    if (!nim || seen.has(nim)) continue;
    const std = (students || []).find((s) => String(s.nim).trim() === nim);
    if (!std) return { ok: false, message: `NIM ${nim} tidak terdaftar sebagai mahasiswa.` };
    if (String(std.class).trim() !== leaderClass) {
      return { ok: false, message: `NIM ${nim} bukan mahasiswa kelas ${leaderClass}.` };
    }
    seen.add(nim);
    members.push(nim);
  }

  if (members.length < 2) {
    return { ok: false, message: "Kelompok minimal 2 orang (ketua + 1 anggota)." };
  }

  return { ok: true, members };
}

/**
 * Heuristic detector for obvious AI/LLM generation boilerplate phrases in student reports.
 */
export function detectAiIndicators(text) {
  if (!text || typeof text !== "string") {
    return { isAiIndicated: false, aiIndicatedReason: "" };
  }

  const aiPatterns = [
    { regex: /sebagai (seorang )?model bahasa/i, reason: "Memuat frasa identitas AI 'sebagai model bahasa'." },
    { regex: /as an ai (language )?model/i, reason: "Memuat frasa bahasa Inggris 'as an AI language model'." },
    { regex: /(tentu|baiklah),? berikut (adalah )?(kode|penjelasan|langkah)/i, reason: "Memuat gaya pembuka percakapan khas chatbot AI." },
    { regex: /certainly,? here (is|are)/i, reason: "Memuat boilerplate pembuka AI 'Certainly, here is'." },
    { regex: /i hope this (helps|explanation helps)/i, reason: "Memuat penutup khas chatbot 'I hope this helps'." },
    { regex: /semoga (penjelasan ini|kode ini )?(dapat )?membantu/i, reason: "Memuat penutup khas chatbot AI." },
    { regex: /pembahasan mendalam mengenai implementasi di atas/i, reason: "Memuat pola template eksposisi generik AI." },
  ];

  for (const { regex, reason } of aiPatterns) {
    if (regex.test(text)) {
      return { isAiIndicated: true, aiIndicatedReason: reason };
    }
  }

  return { isAiIndicated: false, aiIndicatedReason: "" };
}

/** Cari reward quiz (rank + behavior + points) seorang mahasiswa untuk assignment + kelas. */
export function findQuizReward(quizRecords, assignmentId, studentClass, studentNim) {
  const rec = (quizRecords || []).find(
    (r) => r.assignmentId === assignmentId && r.studentClass === studentClass
  );
  if (!rec) return null;
  const nim = String(studentNim).trim();
  return normalizeQuizBonusEntries(rec).find((entry) => entry.nim === nim) || null;
}

/** Terapkan efek bonus ke satu submission; bonus poin tanpa nilai dasar tidak mengubah apa pun. */
export function withQuizBonusApplied(submission, reward, quizBy) {
  const rank = Number(reward?.rank) || 0;
  const freeLaprak = reward?.behavior === "free_laprak";
  const alreadyRanked = Number(submission.quizRank) > 0;
  const base =
    submission.quizBaseScore ??
    (alreadyRanked ? submission.draftScore ?? submission.rawScore : submission.finalScore ?? submission.draftScore ?? submission.rawScore);
  if (base == null && !freeLaprak) return submission;
  const baseScore = Number(base ?? 0);
  const { score, bonus } = applyQuizBonus(baseScore, reward);
  return {
    ...submission,
    quizBaseScore: baseScore,
    quizPreviousFinalScore: alreadyRanked ? submission.quizPreviousFinalScore : submission.finalScore ?? null,
    quizPreviousIsValidated: alreadyRanked ? submission.quizPreviousIsValidated : Boolean(submission.isValidated),
    quizPreviousStatus: alreadyRanked ? submission.quizPreviousStatus : submission.status,
    quizPreviousGradedAt: alreadyRanked ? submission.quizPreviousGradedAt : submission.gradedAt,
    quizPreviousGradedBy: alreadyRanked ? submission.quizPreviousGradedBy : submission.gradedBy,
    quizPreviousFeedback: alreadyRanked ? submission.quizPreviousFeedback : submission.feedback,
    finalScore: score,
    isValidated: true,
    status: "VALIDATED",
    gradedAt: new Date().toISOString(),
    gradedBy: `${quizBy || "Pengajar"} (Quiz Rank ${rank}${freeLaprak ? " - Bebas Laprak" : ` +${bonus}`})`,
    feedback: freeLaprak
      ? `Peringkat ${rank} Quizizz mingguan: bebas laporan praktikum, nilai otomatis 100.`
      : `Peringkat ${rank} Quizizz mingguan: bonus +${bonus} dari nilai akhir (maks 100).`,
    quizRank: rank,
    quizBonus: bonus,
    quizBonusBy: quizBy || "Pengajar",
    quizBonusAt: new Date().toISOString(),
  };
}

export function buildGradingPrompt(assignment, student, prodi = "informatika") {
  if (prodi === "bisnis-digital") {
    return `Anda adalah asisten dosen penilai praktikum Sistem Basis Data untuk Program Studi S1 Bisnis Digital.
Tugas Mahasiswa: "${assignment.title}"
Spesifikasi Tugas:
${assignment.description}

Pedoman Penilaian Holistik (langsung dari isi laporan terhadap soal tugas):
Baca isi laporan mahasiswa dan bandingkan dengan Spesifikasi Tugas di atas. Nilai satu skor akhir berdasarkan:
1. Kelengkapan isi: apakah seluruh komponen yang diminta soal ada di laporan (teori, rancangan/skema, langkah pengerjaan, bukti/output, analisis, ringkasan).
2. Kesesuaian dengan soal: apakah yang dikerjakan mahasiswa menjawab butir-butir Spesifikasi Tugas, bukan topik lain.
3. Bukti pengerjaan: apakah ada bukti nyata mahasiswa mengerjakan (langkah, query/kode, screenshot/output, tabel hasil), bukan sekadar klaim selesai.
4. Analisis dan pemahaman: apakah ada penjelasan alasan/urutan pengerjaan dan pemahaman konsepnya, bukan hanya menempel hasil.
5. Kerapian penyajian: keterbacaan struktur laporan dan minimnya kesalahan penulisan.

Klasifikasi Nilai:
- 86-100: Sangat Baik
- 71-85: Baik
- 60-70: Cukup
- 0-59: Kurang (Wajib Remidi & Revisi)

Prinsip Penilaian Longgar (wajib dipatuhi):
- Beri nilai semurah mungkin. Mahasiswa yang sudah mengumpulkan laporan yang menuntaskan tugas (seluruh komponen soal dikerjakan dengan bukti pengerjaan yang terlihat) sangat dianjurkan mendapat 86-100 (Sangat Baik).
- Kekurangan kecil (typo, format kurang rapi, screenshot kurang jelas) tidak boleh menjatuhkan laporan yang sudah tuntas ke bawah 86; pengurangan kecil seperlunya saja, bukan puluhan poin.
- Nilai di bawah 86 hanya bila ada kekurangan nyata yang relevan: komponen soal tidak dikerjakan, bukti pengerjaan tidak ada, isi menyimpang dari soal, atau laporan benar-benar kosong/tidak ada usaha yang terlihat.
- Jika ragu antara dua skor, selalu pilih yang lebih tinggi.

Deteksi AI (AI Indicated):
Periksa apakah laporan memuat teks yang di-generate langsung oleh AI tanpa diedit mahasiswa.

Laporan milik ${student.nim} - ${student.name} ada pada pesan berikutnya.

Keluarkan HANYA JSON murni tanpa markdown lain:
{
  "rawScore": <total nilai holistik 0-100>,
  "feedback": "<catatan evaluasi singkat dan jelas>",
  "isAiIndicated": <true atau false>,
  "aiIndicatedReason": "<alasan ringkas jika terindikasi AI, atau kosong jika false>"
}`;
  }

  // Default: Informatika (Golang)
  return `Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang).
Tugas Mahasiswa: "${assignment.title}"
Deskripsi Soal & Spesifikasi:
${assignment.description}

Pedoman Rubrik Penilaian S1 Informatika (Alpro 1 - Golang):
Evaluasi laporan praktikum berdasarkan 4 kriteria utama:
1. Kelengkapan: Apakah berkas memuat source code Golang, screenshot output terminal, dan penjelasan alur program.
2. Struktur: Kerapian penulisan kode program (indentasi, penamaan variabel) dan kerapian struktur laporan.
3. Kebenaran Jawaban: Apakah logika algoritma dan output eksekusi program benar sesuai spesifikasi butir soal praktikum.
4. Pemahaman Flow: Apakah mahasiswa menjelaskan alur logika dan jalannya program secara runtut dan tepat.

Klasifikasi Nilai Berdasarkan 4 Tier Rubrik Resmi:
- 90 - 100: Lengkap, terstruktur, jawaban benar, punya pemahaman flow.
- 80 - 89: Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow.
- 65 - 79: Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow.
- < 65: Jawaban salah, tidak lengkap, tidak ada pemahaman flow (Wajib Remidi).

Prinsip Penilaian Longgar (wajib dipatuhi):
- Beri nilai semurah mungkin. Mahasiswa yang sudah mengumpulkan laporan berisi source code Golang dan penjelasan alur yang menuntaskan soal sangat dianjurkan mendapat 86-100 (Sangat Baik).
- Kekurangan kecil (indentasi berantakan, typo, screenshot kurang jelas, penjelasan singkat tapi ada usaha) tidak boleh menjatuhkan laporan yang sudah tuntas ke bawah 86; pengurangan kecil seperlunya saja, bukan puluhan poin.
- Nilai di bawah 86 hanya bila ada kekurangan nyata yang relevan: tidak ada source code sama sekali, komponen soal tidak dikerjakan, atau benar-benar tidak ada usaha yang terlihat.
- Jika ragu antara dua skor, selalu pilih yang lebih tinggi.

Analisis Indikasi AI (AI Indicated):
Periksa apakah dokumen laporan dan/atau kode program terindikasi kuat digenerate secara langsung oleh AI (ChatGPT, Claude, LLM):
- Frasa pembuka/penutup klise AI ('Tentu, berikut...', 'Sebagai kesimpulan...', 'Penting untuk diingat bahwa...').
- Komentar kode berlebihan di setiap baris dengan gaya template LLM.
- Narasi penjelasan textbook yang tidak wajar ditulis mahasiswa praktikum tingkat awal.
Set "isAiIndicated": true jika terindikasi kuat buatan AI, atau false jika tulisan natural mahasiswa.
Set "aiIndicatedReason": alasan singkat jika terindikasi AI, atau kosong jika false.

Catatan Tambahan:
- Jangan mengurangi nilai karena keterlambatan waktu, karena penalti waktu (-5 per hari) dihitung terpisah oleh sistem.
- Berikan feedback evaluasi yang objektif, konstruktif, dan to-the-point dalam Bahasa Indonesia (2-3 kalimat) merujuk pada 4 kriteria rubrik di atas.

Laporan milik ${student.nim} - ${student.name} ada pada pesan berikutnya.

Keluarkan HANYA JSON murni tanpa markdown lain:
{
  "rawScore": <angka bulat riil antara 0 dan 100>,
  "feedback": "<catatan evaluasi singkat dan jelas>",
  "isAiIndicated": <true atau false>,
  "aiIndicatedReason": "<alasan ringkas jika terindikasi AI, atau kosongkan jika false>"
}`;
}

export function parseAiGradingResponse(rawOutput, prodi = "informatika") {
  const unreadable = { rawScore: null, feedback: "", isAiIndicated: false, aiIndicatedReason: "" };
  if (!rawOutput) return unreadable;

  let parsed = null;
  try {
    parsed = JSON.parse(rawOutput.trim());
  } catch {
    const jsonMatch = rawOutput.match(/\{[\s\S]*?\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch {}
    }
  }

  if (parsed && typeof parsed === "object") {
    let rawScore = null;
    let rubricScores = undefined;

    if (prodi === "bisnis-digital" && parsed.rubricScores && typeof parsed.rubricScores === "object") {
      const rs = parsed.rubricScores;
      rubricScores = {
        strukturLaporan: Math.max(0, Math.min(100, Number(rs.strukturLaporan) || 0)),
        tugasGuided: Math.max(0, Math.min(100, Number(rs.tugasGuided) || 0)),
        tugasUnguided: Math.max(0, Math.min(100, Number(rs.tugasUnguided) || 0)),
        analisisPemahaman: Math.max(0, Math.min(100, Number(rs.analisisPemahaman) || 0)),
        kreativitasInisiatif: Math.max(0, Math.min(100, Number(rs.kreativitasInisiatif) || 0)),
      };
      rawScore = calculateRubricGrade(rubricScores);
    } else if (typeof parsed.rawScore === "number") {
      rawScore = Math.max(0, Math.min(100, Math.round(parsed.rawScore)));
    }

    const isAiIndicated = Boolean(parsed.isAiIndicated);
    const aiIndicatedReason = parsed.aiIndicatedReason ? String(parsed.aiIndicatedReason).trim() : "";

    return {
      rawScore,
      rubricScores,
      feedback: parsed.feedback || "Evaluasi otomatis selesai.",
      isAiIndicated,
      aiIndicatedReason,
    };
  }

  return unreadable;
}
