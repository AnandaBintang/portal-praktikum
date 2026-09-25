/**
 * Business logic for grading calculations, penalties, and AI prompt building.
 */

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
 * Clamp final score after late penalty deduction.
 * If student submitted, threshold floor is 2 (2/100).
 * Maximum is 100.
 */
export function clampGrade(rawScore, penaltyPoints = 0) {
  const computed = rawScore - penaltyPoints;
  // Floor threshold is 2/100 for any submission that was turned in
  if (computed < 2) return 2;
  if (computed > 100) return 100;
  return Math.round(computed);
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

export function buildGradingPrompt(assignment, student, pdfText) {
  return `Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang).
Tugas Mahasiswa: "${assignment.title}"
Deskripsi Soal & Spesifikasi:
${assignment.description}

Pedoman Penilaian Objektif:
1. Berikan nilai secara OBJEKTIF dan RIIL pada rentang 0 s/d 100 berdasarkan kebenaran kode Golang, output terminal, dan kelengkapan pembahasan. JANGAN membagus-baguskan nilai dan JANGAN menjelek-jelekkan nilai:
   - 0-30: Laporan kosong, salah tugas sama sekali, atau tidak ada kode program Golang yang relevan.
   - 31-60: Kode program tidak lengkap, sintaks banyak error/tidak bisa dijalankan, atau hanya screenshot tanpa kode dan tanpa pembahasan alur.
   - 61-79: Kode program ada dan berjalan sebagian, namun terdapat kesalahan logika, pembahasan sangat minim/tidak lengkap, atau format laporan kurang terstruktur.
   - 80-89: Solusi program benar dan berjalan sesuai spesifikasi soal, output sesuai contoh, analisis alur logika dan penjelasan variabel memadai.
   - 90-100: Solusi sangat tepat, kode bersih dan idiomatik Golang, penanganan edge cases baik, penjelasan dan screenshot hasil eksekusi terminal sangat lengkap dan rapi.
2. Analisis Indikasi AI (AI Indicated):
   Periksa apakah dokumen laporan dan/atau kode program terindikasi kuat digenerate secara langsung oleh AI (ChatGPT, Claude, LLM):
   - Frasa pembuka/penutup klise AI ('Tentu, berikut...', 'Sebagai kesimpulan...', 'Penting untuk diingat bahwa...').
   - Komentar kode berlebihan di setiap baris dengan gaya template LLM.
   - Narasi penjelasan textbook yang tidak wajar ditulis mahasiswa praktikum tingkat awal.
   Set "isAiIndicated": true jika terindikasi kuat buatan AI, atau false jika tulisan natural mahasiswa.
   Set "aiIndicatedReason": alasan singkat jika terindikasi AI, atau kosong jika false.
3. Jangan mengurangi nilai karena keterlambatan waktu, karena penalti waktu (-5 per hari) dihitung terpisah oleh sistem.
4. Berikan feedback evaluasi yang objektif, konstruktif, dan to-the-point dalam Bahasa Indonesia (2-3 kalimat).

Laporan Praktikum Mahasiswa (${student.nim} - ${student.name}):
"""
${pdfText.slice(0, 7000)}
"""

Keluarkan HANYA JSON murni tanpa markdown lain:
{
  "rawScore": <angka bulat riil antara 0 dan 100>,
  "feedback": "<catatan evaluasi singkat dan jelas>",
  "isAiIndicated": <true atau false>,
  "aiIndicatedReason": "<alasan ringkas jika terindikasi AI, atau kosongkan jika false>"
}`;
}

export function parseAiGradingResponse(rawOutput) {
  if (!rawOutput) {
    return {
      rawScore: 75,
      feedback: "Laporan berhasil dikumpulkan.",
      isAiIndicated: false,
      aiIndicatedReason: "",
    };
  }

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
    let rawScore = 75;
    if (typeof parsed.rawScore === "number") {
      rawScore = Math.max(0, Math.min(100, Math.round(parsed.rawScore)));
    }

    const isAiIndicated = Boolean(parsed.isAiIndicated);
    const aiIndicatedReason = parsed.aiIndicatedReason ? String(parsed.aiIndicatedReason).trim() : "";

    return {
      rawScore,
      feedback: parsed.feedback || "Evaluasi otomatis selesai.",
      isAiIndicated,
      aiIndicatedReason,
    };
  }

  return {
    rawScore: 75,
    feedback: "Format evaluasi standar.",
    isAiIndicated: false,
    aiIndicatedReason: "",
  };
}
