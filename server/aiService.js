import { buildGradingPrompt, parseAiGradingResponse, clampGrade } from "./gradingLogic.js";

const NINE_ROUTER_URL = process.env.NINE_ROUTER_URL || "http://127.0.0.1:20128/v1/chat/completions";
const NINE_ROUTER_API_KEY = process.env.NINE_ROUTER_API_KEY || "";

export async function gradeSubmissionWithAi(assignment, student, pdfText, penaltyPoints = 0) {
  const prompt = buildGradingPrompt(assignment, student, pdfText);

  let rawScore = 85;
  let feedback = "Laporan praktikum berhasil dievaluasi otomatis.";
  let gradedBy = "AI 9Router (Draft Rekomendasi)";

  try {
    const response = await fetch(NINE_ROUTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${NINE_ROUTER_API_KEY}`,
      },
      body: JSON.stringify({
        model: "assistant-default",
        stream: false,
        messages: [
          {
            role: "system",
            content: "Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang). Berikan penilaian objektif berdasarkan rubrik dan keluarkan HANYA JSON valid.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.2,
        max_tokens: 300,
      }),
      signal: AbortSignal.timeout(25000), // 25s timeout
    });

    if (response.ok) {
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (content) {
        const parsed = parseAiGradingResponse(content);
        if (typeof parsed.rawScore === "number") {
          rawScore = Math.max(80, Math.min(100, Math.round(parsed.rawScore)));
        }
        if (parsed.feedback) {
          feedback = parsed.feedback;
        }
      }
    } else {
      console.warn("9Router non-200 response:", response.status, await response.text());
      // Fallback heuristic based on length and content
      if (pdfText.length > 2500 && pdfText.includes("package main")) {
        rawScore = 95;
        feedback = "Struktur kode Golang dan laporan lengkap dengan analisis alur logika yang baik.";
      } else if (pdfText.length > 1000) {
        rawScore = 88;
        feedback = "Kode program ada, namun pembahasan fungsi dan penanganan error masih perlu diperdalam.";
      } else {
        rawScore = 80;
        feedback = "Laporan memuat kode program dasar, disarankan melengkapi penjelasan narasi dan screenshot eksekusi.";
      }
      gradedBy = "AI Heuristic Engine (Fallback)";
    }
  } catch (err) {
    console.error("Auto-grading AI error:", err.message);
    if (pdfText.length > 2500 && pdfText.includes("package main")) {
      rawScore = 95;
      feedback = "Struktur kode Golang dan laporan lengkap dengan analisis alur logika yang baik.";
    } else if (pdfText.length > 1000) {
      rawScore = 88;
      feedback = "Kode program ada, namun pembahasan fungsi dan penanganan error masih perlu diperdalam.";
    } else {
      rawScore = 80;
      feedback = "Laporan memuat kode program dasar, disarankan melengkapi penjelasan narasi dan screenshot eksekusi.";
    }
    gradedBy = "AI Heuristic Engine (Fallback)";
  }

  // Calculate final score with lateness penalty clamped at threshold 60
  const finalScore = clampGrade(rawScore, penaltyPoints);

  return {
    rawScore,
    penaltyPoints,
    finalScore,
    feedback,
    gradedBy,
    gradedAt: new Date().toISOString(),
  };
}
