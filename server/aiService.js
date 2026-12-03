import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildGradingPrompt,
  parseAiGradingResponse,
  clampGrade,
  detectAiIndicators,
} from "./gradingLogic.js";
import { extractTextFromPdf } from "./pdfExtractor.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to ensure .env is loaded dynamically
function getEnvConfig() {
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

  return {
    url: process.env.NINE_ROUTER_URL || "http://127.0.0.1:20128/v1/chat/completions",
    apiKey: process.env.NINE_ROUTER_API_KEY || "",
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
  let rubricScores = prodi === "bisnis-digital" ? {
    strukturLaporan: 75,
    tugasGuided: 75,
    tugasUnguided: 75,
    analisisPemahaman: 75,
    kreativitasInisiatif: 75,
  } : undefined;
  let feedback = "Laporan praktikum berhasil dievaluasi otomatis.";
  let gradedBy = "Draf Rekomendasi Sistem";

  try {
    const systemPrompt = prodi === "bisnis-digital"
      ? "Anda adalah asisten dosen penilai praktikum Sistem Basis Data (S1 Bisnis Digital). Evaluasi laporan berdasarkan 5 aspek Rubrik Penilaian 2026 (Struktur 10%, Tugas Guided 30%, Tugas Unguided 30%, Analisis 20%, Kreativitas 10%). Nilai pengerjaan tugas guided dan unguided berdasarkan kesesuaian dengan instruksi tugas, bukan alat atau perangkat lunak tertentu. Keluarkan HANYA JSON valid."
      : "Anda adalah asisten dosen penilai praktikum Algoritma dan Pemrograman 1 (Golang). Berikan penilaian objektif dan riil (0-100) serta deteksi indikasi AI sesuai pedoman, keluarkan HANYA JSON valid.";

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "assistant-default",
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
        max_tokens: 500,
      }),
      signal: AbortSignal.timeout(25000), // 25s timeout
    });

    if (response.ok) {
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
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
      console.warn("AI service non-200 response:", response.status, await response.text());
      if (prodi === "bisnis-digital") {
        const hasGuided = /guided/i.test(pdfText);
        const hasUnguided = /unguided/i.test(pdfText);
        let s = 80, g = hasGuided ? 85 : 55, u = hasUnguided ? 85 : 55, a = 75, k = 70;
        if (pdfText.length > 2000 && hasGuided && hasUnguided) {
          s = 90; g = 90; u = 90; a = 85; k = 80;
        }
        rubricScores = { strukturLaporan: s, tugasGuided: g, tugasUnguided: u, analisisPemahaman: a, kreativitasInisiatif: k };
        rawScore = Math.round((s * 0.10 + g * 0.30 + u * 0.30 + a * 0.20 + k * 0.10) * 10) / 10;
        feedback = `Evaluasi laporan Sistem Basis Data (Rubrik 2026): Tugas guided (${hasGuided ? "terdokumentasi" : "belum terdokumentasi"}), tugas unguided (${hasUnguided ? "terdokumentasi" : "belum terdokumentasi"}).`;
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
      const hasGuided = /guided/i.test(pdfText);
      const hasUnguided = /unguided/i.test(pdfText);
      let s = 80, g = hasGuided ? 85 : 55, u = hasUnguided ? 85 : 55, a = 75, k = 70;
      if (pdfText.length > 2000 && hasGuided && hasUnguided) {
        s = 90; g = 90; u = 90; a = 85; k = 80;
      }
      rubricScores = { strukturLaporan: s, tugasGuided: g, tugasUnguided: u, analisisPemahaman: a, kreativitasInisiatif: k };
      rawScore = Math.round((s * 0.10 + g * 0.30 + u * 0.30 + a * 0.20 + k * 0.10) * 10) / 10;
      feedback = `Evaluasi laporan Sistem Basis Data (Rubrik 2026): Tugas guided (${hasGuided ? "terdokumentasi" : "belum terdokumentasi"}), tugas unguided (${hasUnguided ? "terdokumentasi" : "belum terdokumentasi"}).`;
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
        model: "assistant-default",
        stream: false,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: messageContent },
        ],
        temperature: 0.2,
        max_tokens: 600,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (response.ok) {
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content || "";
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
