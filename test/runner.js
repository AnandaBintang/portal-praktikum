import assert from "node:assert";
import {
  calculateLatePenalty,
  clampGrade,
  buildGradingPrompt,
  parseAiGradingResponse,
  detectAiIndicators,
} from "../server/gradingLogic.js";

console.log("Running Unit Tests: Grading & Penalty Logic (Updated Threshold & AI Indicated)...");

// Test 1: On-time submission penalty is 0
{
  const deadline = "2026-09-20T23:59:00.000Z";
  const submittedAt = "2026-09-20T20:00:00.000Z";
  const penalty = calculateLatePenalty(submittedAt, deadline);
  assert.strictEqual(penalty.daysLate, 0);
  assert.strictEqual(penalty.penaltyPoints, 0);
  assert.strictEqual(penalty.isLate, false);
}

// Test 2: 1 day late submission -> -5 points
{
  const deadline = "2026-09-20T23:59:00.000Z";
  const submittedAt = "2026-09-21T12:00:00.000Z";
  const penalty = calculateLatePenalty(submittedAt, deadline);
  assert.strictEqual(penalty.daysLate, 1);
  assert.strictEqual(penalty.penaltyPoints, 5);
  assert.strictEqual(penalty.isLate, true);
}

// Test 3: Floor threshold 2 clamp (minimum score 2/100 if submitted, regardless of late penalty)
{
  // Raw score 50 - 60 penalty = -10 -> must clamp to 2
  const floorScore = clampGrade(50, 60);
  assert.strictEqual(floorScore, 2, "Late submission score should clamp to floor threshold 2");

  // Raw score 10 - 20 penalty = -10 -> must clamp to 2
  const lowFloor = clampGrade(10, 20);
  assert.strictEqual(lowFloor, 2);

  // Raw score 95 - 10 penalty = 85 -> 85
  const normalScore = clampGrade(95, 10);
  assert.strictEqual(normalScore, 85);

  // Raw score 40 - 0 penalty = 40 (objective real score, no floor of 80 or 60)
  const realScore = clampGrade(40, 0);
  assert.strictEqual(realScore, 40, "Objective real score should not be artificially boosted to 80");
}

// Test 4: Parse AI response JSON with objective score and AI indication
{
  const mockAiOutput = `\`\`\`json
{
  "rawScore": 45,
  "feedback": "Kode Golang mengalami compile error pada tipe data dan rumus belum sesuai.",
  "isAiIndicated": true,
  "aiIndicatedReason": "Format penjelasan menggunakan template khas ChatGPT dan frasa klise AI."
}
\`\`\``;
  const parsed = parseAiGradingResponse(mockAiOutput);
  assert.strictEqual(parsed.rawScore, 45, "Should preserve objective score 45");
  assert.strictEqual(parsed.isAiIndicated, true);
  assert.ok(parsed.aiIndicatedReason.includes("ChatGPT"));
}

// Test 5: Heuristic detection of AI boilerplate text
{
  const aiText = "Sebagai model bahasa AI, tentu berikut adalah kode perhitungan luas lingkaran di Golang.";
  const humanText = "Laporan praktikum modul 1. Kode program menghitung luas lingkaran dan konversi suhu.";
  
  assert.strictEqual(detectAiIndicators(aiText).isAiIndicated, true);
  assert.strictEqual(detectAiIndicators(humanText).isAiIndicated, false);
}

console.log("All unit tests passed successfully!");
