import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildGradingPrompt,
  parseAiGradingResponse,
  clampGrade,
  detectAiIndicators,
  isTruncatedAiResponse,
} from "./gradingLogic.js";
import { extractTextFromPdf } from "./pdfExtractor.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Model penilaian otomatis dipatok agar hasil konsisten dan dapat diaudit.
// Budget token diambil dari pengukuran 21 laporan nyata pada model ini:
// penilaian laporan median 1.025 token, p90 2.355 token, maksimum 2.703 token.
// Batas 4.000 memberi ruang atas variasi antar pemanggilan, karena laporan yang
// sama dapat memakai 539 sampai 2.355 token output pada percobaan berbeda.
const AI_MODEL = process.env.NINE_ROUTER_MODEL || "cmc/deepseek/deepseek-v4.1-flash";
const AI_GRADING_MAX_TOKENS = Number(process.env.NINE_ROUTER_MAX_TOKENS || 4000);
const AI_GRADING_TIMEOUT_MS = 60000;

// Generator judul dan deskripsi tugas hanya mengeluarkan satu objek JSON pendek:
// pengukuran 3 lembar soal memberi 694 sampai 1.138 token output, batas 2.000
// menyisakan ruang untuk lembar soal yang lebih padat.
const AI_DETAIL_MAX_TOKENS = Number(process.env.NINE_ROUTER_DETAIL_MAX_TOKENS || 2000);
const AI_DETAIL_TIMEOUT_MS = 60000;

// Helper to ensure .env is loaded dynamically
export function getEnvConfig() {
  // If not yet present in process.env, try reading .env from project root
  if (!process.env.NINE_ROUTER_API_KEY) {
    const rootEnvPath = path.resolve(__dirname, "../.env");
    if (fs.existsSync(rootEnvPath)) {
      try {
        const lines = fs.readFileSync(rootEnvPath, "utf8").split("\n");
        for (const line of lines) {
          const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
          if (m && !(m[1] in process.env)) {
            process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
          }
        }
      } catch (e) {
        console.warn("Failed reading .env:", e.message);
      }
    }
  }

  const rawUrl = (process.env.NINE_ROUTER_URL || "http://127.0.0.1:20128/v1/chat/completions")
    .trim()
    .replace(/\/+$/, "");
  const url = rawUrl.endsWith("/chat/completions")
    ? rawUrl
    : `${rawUrl}/chat/completions`;
  return {
    url,
    apiKey: process.env.NINE_ROUTER_API_KEY || "",
    model: AI_MODEL,
  };
}

export async function gradeSubmissionWithAi(assignment, student, pdfText, penaltyPoints = 0) {
  const prodi = assignment?.prodi || "informatika";
  const prompt = buildGradingPrompt(assignment, student, pdfText, prodi);
  const { url, apiKey } = getEnvConfig();

  // Initial heuristic check for obvious AI markers
  const heuristicAi = detectAiIndicators(pdfText);
  let isAiIndicated = heuristicAi.isAiIndicated;
  let aiIndicatedReason = heuristicAi.aiIndicatedReason;

  let rawScore = 75;
  // Penilaian Bisnis Digital sekarang holistik seperti Informatika: satu
  // rawScore dari model, tanpa rincian aspek. rubricScores hanya terisi
  // bila model lama masih mengirimnya dan parser menerimanya.
  let rubricScores = undefined;
  let feedback = "Laporan praktikum berhasil dievaluasi otomatis.";
  let gradedBy = "Draf Rekomendasi Sistem";

  try {
    const systemPrompt = prodi === "bisnis-digital"
      ? "Anda adalah asisten dosen penilai praktikum Sistem Basis Data (S1 Bisnis Digital). Baca isi laporan dan bandingkan langsung dengan soal tugas: nilai kelengkapan isi, kesesuaian dengan soal, bukti pengerjaan, analisis, dan kerapian, lalu beri satu skor holistik. Jangan menilai berdasarkan label atau perangkat lunak tertentu. Keluarkan HANYA JSON valid."
      : "Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang). Berikan penilaian objektif dan riil (0-100) serta deteksi indikasi AI sesuai pedoman, keluarkan HANYA JSON valid.";

    const callModel = (maxTokens) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        stream: false,
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.2,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(AI_GRADING_TIMEOUT_MS),
    });

    let response = await callModel(AI_GRADING_MAX_TOKENS);
    let data = response.ok ? await response.json() : null;

    // Output yang menyentuh batas token berisiko JSON tidak lengkap. Ulangi sekali
    // dengan budget dua kali lipat sebelum menyerah ke mesin heuristic.
    if (response.ok && isTruncatedAiResponse(data?.choices?.[0])) {
      console.warn("AI grading terpotong pada max_tokens", AI_GRADING_MAX_TOKENS, "- mengulang dengan budget lebih besar");
      response = await callModel(AI_GRADING_MAX_TOKENS * 2);
      data = response.ok ? await response.json() : null;
    }

    if (response.ok && !isTruncatedAiResponse(data?.choices?.[0])) {
      const content = data?.choices?.[0]?.message?.content;
      if (content) {
        const parsed = parseAiGradingResponse(content, prodi);
        if (typeof parsed.rawScore === "number") {
          rawScore = Math.max(0, Math.min(100, Math.round(parsed.rawScore)));
        }
        if (parsed.rubricScores) {
          rubricScores = parsed.rubricScores;
        }
        if (parsed.feedback) {
          feedback = parsed.feedback;
        }
        if (parsed.isAiIndicated) {
          isAiIndicated = true;
          aiIndicatedReason = parsed.aiIndicatedReason || aiIndicatedReason || "Dokumen dan/atau kode terindikasi dibuat oleh AI.";
        }
      }
    } else {
      if (!response.ok) {
        console.warn("AI service non-200 response:", response.status, await response.text());
      } else {
        console.warn("AI grading diabaikan: output tetap terpotong setelah percobaan ulang, memakai mesin heuristic.");
      }
      if (prodi === "bisnis-digital") {
        // Fallback holistik (tanpa aspek guided/unguided): bukti pengerjaan
        // yang terlihat di teks menentukan skor kasar.
        const hasEvidence = /create\s+table|join|select\s+/i.test(pdfText);
        if (pdfText.length > 2000 && hasEvidence) {
          rawScore = 88;
          feedback = "Evaluasi otomatis fallback: laporan panjang berisi bukti pengerjaan (skema/query) yang terlihat.";
        } else if (pdfText.length > 1000 && hasEvidence) {
          rawScore = 80;
          feedback = "Evaluasi otomatis fallback: ada bukti pengerjaan, namun isi laporan masih cukup singkat.";
        } else if (pdfText.length > 500) {
          rawScore = 65;
          feedback = "Evaluasi otomatis fallback: laporan ada, namun bukti pengerjaan dan analisis masih sangat minim.";
        } else {
          rawScore = 40;
          feedback = "Evaluasi otomatis fallback: isi laporan sangat singkat, belum memenuhi spesifikasi tugas.";
        }
      } else {
        if (pdfText.length > 2500 && pdfText.includes("package main")) {
          rawScore = 90;
          feedback = "Struktur kode Golang dan laporan lengkap dengan analisis alur logika yang baik.";
        } else if (pdfText.length > 1000 && pdfText.includes("package main")) {
          rawScore = 80;
          feedback = "Kode program ada, namun pembahasan fungsi dan penanganan error masih perlu diperdalam.";
        } else if (pdfText.length > 500) {
          rawScore = 65;
          feedback = "Laporan memuat kode program dasar, pembahasan masih sangat minim.";
        } else {
          rawScore = 40;
          feedback = "Isi laporan sangat singkat, belum memenuhi standar spesifikasi tugas praktikum.";
        }
      }
      gradedBy = "AI Heuristic Engine (Fallback)";
    }
  } catch (err) {
    console.error("Auto-grading AI error:", err.message);
    if (prodi === "bisnis-digital") {
      const hasEvidence = /create\s+table|join|select\s+/i.test(pdfText);
      if (pdfText.length > 2000 && hasEvidence) {
        rawScore = 88;
        feedback = "Evaluasi otomatis fallback: laporan panjang berisi bukti pengerjaan (skema/query) yang terlihat.";
      } else if (pdfText.length > 1000 && hasEvidence) {
        rawScore = 80;
        feedback = "Evaluasi otomatis fallback: ada bukti pengerjaan, namun isi laporan masih cukup singkat.";
      } else if (pdfText.length > 500) {
        rawScore = 65;
        feedback = "Evaluasi otomatis fallback: laporan ada, namun bukti pengerjaan dan analisis masih sangat minim.";
      } else {
        rawScore = 40;
        feedback = "Evaluasi otomatis fallback: isi laporan sangat singkat, belum memenuhi spesifikasi tugas.";
      }
    } else {
      if (pdfText.length > 2500 && pdfText.includes("package main")) {
        rawScore = 90;
        feedback = "Struktur kode Golang dan laporan lengkap dengan analisis alur logika yang baik.";
      } else if (pdfText.length > 1000 && pdfText.includes("package main")) {
        rawScore = 80;
        feedback = "Kode program ada, namun pembahasan fungsi dan penanganan error masih perlu diperdalam.";
      } else if (pdfText.length > 500) {
        rawScore = 65;
        feedback = "Laporan memuat kode program dasar, pembahasan masih sangat minim.";
      } else {
        rawScore = 40;
        feedback = "Isi laporan sangat singkat, belum memenuhi standar spesifikasi tugas praktikum.";
      }
    }
    gradedBy = "AI Heuristic Engine (Fallback)";
  }

  // Calculate final score with lateness penalty clamped at threshold 2
  const finalScore = clampGrade(rawScore, penaltyPoints);

  return {
    rawScore,
    rubricScores,
    penaltyPoints,
    finalScore,
    feedback,
    gradedBy,
    gradedAt: new Date().toISOString(),
    isAiIndicated,
    aiIndicatedReason,
  };
}

export async function generateAssignmentDetailsFromFile(filePath, fileMime, weekNumber = 1) {
  const { url, apiKey } = getEnvConfig();
  const isPdf = fileMime === "application/pdf" || filePath.toLowerCase().endsWith(".pdf");
  let promptText = "";

  if (isPdf) {
    try {
      const extracted = await extractTextFromPdf(filePath);
      promptText = `Isi lembar soal praktikum:\n${extracted.slice(0, 3000)}`;
    } catch (e) {
      console.error("PDF extract failed for auto-generate:", e.message);
      promptText = "Lembar soal tugas mandiri praktikum pemrograman Golang.";
    }
  }

  const systemInstruction = `Anda adalah asisten dosen Algoritma & Pemrograman 1 (Golang). Analisis isi lembar soal praktikum untuk Pekan ${weekNumber}. Buat judul tugas ringkas yang diawali 'Week ${weekNumber}: ' dan mencerminkan topik soal, serta susun deskripsi butir-butir soal yang jelas, rapi, dan terstruktur. Keluarkan HANYA format JSON valid tanpa penjelasan tambahan: {"title": "Week ${weekNumber}: <Judul Topik>", "description": "<Rincian butir soal 1, 2, dst.>"}`;

  try {
    let messageContent = [];
    if (!isPdf) {
      const buffer = fs.readFileSync(filePath);
      const b64 = buffer.toString("base64");
      const ext = path.extname(filePath).slice(1) || "jpeg";
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      const dataUrl = `data:${mime};base64,${b64}`;

      messageContent = [
        { type: "text", text: `Ekstrak judul topik singkat dan butir soal tugas praktikum dari gambar ini untuk Pekan ${weekNumber}. Output HANYA format JSON valid: {"title": "Week ${weekNumber}: <judul>", "description": "<deskripsi butir soal>"}` },
        { type: "image_url", image_url: { url: dataUrl } },
      ];
    } else {
      messageContent = [
        { type: "text", text: promptText },
      ];
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        stream: false,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: messageContent },
        ],
        temperature: 0.2,
        max_tokens: AI_DETAIL_MAX_TOKENS,
      }),
      signal: AbortSignal.timeout(AI_DETAIL_TIMEOUT_MS),
    });

    if (response.ok) {
      const data = await response.json();
      if (isTruncatedAiResponse(data?.choices?.[0])) {
        console.warn("AI auto-generate terpotong pada max_tokens", AI_DETAIL_MAX_TOKENS);
      }
      const content = isTruncatedAiResponse(data?.choices?.[0]) ? "" : (data.choices?.[0]?.message?.content || "");
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.title || parsed.description) {
          return {
            title: parsed.title || `Week ${weekNumber}: Tugas Mandiri Praktikum`,
            description: parsed.description || `Tugas Mandiri Week ${weekNumber}: Kerjakan soal sesuai berkas lampiran praktikum.`,
          };
        }
      }
    } else {
      console.warn("AI service auto-generate non-200:", response.status, await response.text());
    }
  } catch (err) {
    console.error("AI auto-generate details error:", err.message);
  }

  // Fallback
  return {
    title: `Week ${weekNumber}: Tugas Mandiri Praktikum`,
    description: `Tugas Mandiri Week ${weekNumber}: Kerjakan soal sesuai dengan berkas lampiran praktikum yang tertera.`,
  };
}
