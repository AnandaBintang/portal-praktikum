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

export function clampGrade(rawScore, penaltyPoints = 0) {
  const computed = rawScore - penaltyPoints;
  // Floor threshold is 60, maximum is 100
  if (computed < 60) return 60;
  if (computed > 100) return 100;
  return computed;
}

export function buildGradingPrompt(assignment, student, pdfText) {
  return `Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang).
Tugas Mahasiswa: "${assignment.title}"
Deskripsi Soal:
${assignment.description}

Pedoman Penilaian:
1. Skor dasar 80 jika laporan hanya menampilkan screenshot potongan kode tanpa penjelasan atau penjelasannya sangat minim.
2. Skor berkisar 81 s/d 99 jika terdapat penjelasan alur logika, variabel, dan hasil eksekusi namun ada kekurangan minor.
3. Skor 100 jika laporan sangat lengkap, rapi, penjelasan konsep Golang terstruktur dengan baik dan mudah dipahami.
4. Jangan mengurangi nilai karena keterlambatan waktu, karena penalti waktu (-5 per hari) dihitung terpisah oleh sistem.
5. Berikan feedback evaluasi konstruktif dalam Bahasa Indonesia (maksimal 3-4 kalimat).

Laporan Praktikum Mahasiswa (${student.nim} - ${student.name}):
"""
${pdfText.slice(0, 7000)}
"""

Keluarkan HANYA JSON murni tanpa markdown lain:
{
  "rawScore": <angka bulat antara 80 dan 100>,
  "feedback": "<catatan evaluasi singkat dan jelas>"
}`;
}

export function parseAiGradingResponse(rawOutput) {
  if (!rawOutput) {
    return { rawScore: 80, feedback: "Laporan berhasil dikumpulkan." };
  }

  try {
    // Attempt direct parse
    return JSON.parse(rawOutput.trim());
  } catch {
    // Attempt markdown json match
    const jsonMatch = rawOutput.match(/\{[\s\S]*?\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          rawScore: typeof parsed.rawScore === "number" ? parsed.rawScore : 80,
          feedback: parsed.feedback || "Evaluasi otomatis selesai."
        };
      } catch {}
    }
    return { rawScore: 80, feedback: "Format evaluasi standar." };
  }
}
