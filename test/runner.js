import assert from "node:assert";
import { calculateLatePenalty, clampGrade, buildGradingPrompt, parseAiGradingResponse } from "../server/gradingLogic.js";

console.log("Running Unit Tests: Grading & Penalty Logic...");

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

// Test 3: 3 days late submission -> -15 points
{
  const deadline = "2026-09-20T23:59:00.000Z";
  const submittedAt = "2026-09-23T23:59:00.000Z";
  const penalty = calculateLatePenalty(submittedAt, deadline);
  assert.strictEqual(penalty.daysLate, 3);
  assert.strictEqual(penalty.penaltyPoints, 15);
  assert.strictEqual(penalty.isLate, true);
}

// Test 4: Floor threshold 60 clamp
{
  // Raw score 80 - 30 penalty = 50 -> must clamp to 60
  const finalScore = clampGrade(80, 30);
  assert.strictEqual(finalScore, 60, "Score should not fall below 60 threshold");

  // Raw score 95 - 10 penalty = 85 -> 85
  const normalScore = clampGrade(95, 10);
  assert.strictEqual(normalScore, 85);

  // Raw score 75 - 0 penalty = 75
  const cleanScore = clampGrade(75, 0);
  assert.strictEqual(cleanScore, 75);
}

// Test 5: Parse AI response JSON safely
{
  const mockAiOutput = `Berikut evaluasi laporan:\n\`\`\`json\n{\n  "rawScore": 92,\n  "feedback": "Penjelasan terstruktur, kode Go berjalan sesuai spesifikasi."\n}\n\`\`\``;
  const parsed = parseAiGradingResponse(mockAiOutput);
  assert.strictEqual(parsed.rawScore, 92);
  assert.ok(parsed.feedback.includes("terstruktur"));
}

console.log("All unit tests passed successfully!");
