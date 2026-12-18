/**
 * Auto-grade output Jawaban Soal:
 *  - LLM 9router mengekstrak expected_input & expected_output dari deskripsi soal.
 *  - Runner Go menjalankan kode mahasiswa dengan stdin tersebut.
 *  - Server membandingkan output aktual dengan expected_output.
 * Hanya bahasa Go yang didukung; bahasa lain ditandai UNSUPPORTED.
 */
import { getEnvConfig } from "./aiService.js";
import * as store from "./onsiteStore.js";
import { runGoProgram } from "./onsiteRunner.js";
import {
  evaluateExecutionOutput,
  MAX_OUTPUT_TEXT_LENGTH,
  parseExpectedIoResponse,
  SUPPORTED_CODE_LANGUAGES,
} from "./onsiteLogic.js";

const DEFAULT_GRADER_TIMEOUT_MS = 45000;
const DEFAULT_GRADER_MAX_TOKENS = 800;

const SYSTEM_PROMPT = `Anda mengekstrak input dan output yang diharapkan dari deskripsi soal praktikum Algoritma dan Pemrograman 1 (Go).
Baca deskripsi soal, lalu tentukan:
- expected_input: teks yang dikirim ke stdin program (string kosong bila tidak ada input).
- expected_output: teks stdout yang diharapkan. Jika ada contoh input/output pada deskripsi, gunakan contoh tersebut.
Keluarkan HANYA JSON valid tanpa markdown atau teks lain:
{"expected_input":"...","expected_output":"..."}`;

const expectedIoCache = new Map();

function promptToPlainText(question) {
  const raw = String(question?.prompt || "");
  if (question?.promptFormat !== "rich") return raw.trim();
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

async function extractExpectedIoWithLlm(question) {
  const cacheKey = question?.id || promptToPlainText(question).slice(0, 200);
  if (expectedIoCache.has(cacheKey)) return expectedIoCache.get(cacheKey);
  const { url, apiKey, model } = getEnvConfig();
  const timeoutMs = Number(process.env.NINE_ROUTER_ONSITE_TIMEOUT_MS) || DEFAULT_GRADER_TIMEOUT_MS;
  const maxTokens = Number(process.env.NINE_ROUTER_ONSITE_MAX_TOKENS) || DEFAULT_GRADER_MAX_TOKENS;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Deskripsi Soal:\n${promptToPlainText(question)}` },
      ],
      temperature: 0,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`9router HTTP ${response.status}: ${body.slice(0, 200)}`);
  }
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content || "";
  const parsed = parseExpectedIoResponse(content);
  if (!parsed) throw new Error("Respons 9router tidak berisi JSON input/output yang valid.");
  expectedIoCache.set(cacheKey, parsed);
  return parsed;
}

async function runAttemptAutoGrade(attemptId) {
  const attempt = await store.getAttemptById(attemptId);
  if (!attempt) return;
  const assessment = await store.getAssessmentById(attempt.assessmentId);
  if (!assessment) return;
  const answers = await store.listAnswersByAttempt(attemptId);
  const questions = new Map(assessment.questions.map((q) => [q.id, q]));
  for (const answer of answers) {
    if (answer.outputStatus) continue;
    const question = questions.get(answer.questionId);
    if (!question) continue;
    const language = String(question.language || "").toLowerCase();
    if (!SUPPORTED_CODE_LANGUAGES.has(language)) {
      await store.saveAnswerOutputGrade(answer.id, {
        expectedInput: null,
        expectedOutput: null,
        actualOutput: null,
        outputStatus: "UNSUPPORTED",
        codeScore: null,
      });
      continue;
    }
    if (!String(answer.code || "").trim()) {
      await store.saveAnswerOutputGrade(answer.id, {
        expectedInput: null,
        expectedOutput: null,
        actualOutput: "",
        outputStatus: "ERROR",
        codeScore: 0,
      });
      continue;
    }
    try {
      const expected = await extractExpectedIoWithLlm(question);
      const run = await runGoProgram({
        code: answer.code,
        stdin: expected.expectedInput,
      });
      const outcome = evaluateExecutionOutput({
        expectedOutput: expected.expectedOutput,
        actualOutput: run.stdout,
        exitCode: run.exitCode,
        timedOut: run.timedOut,
        outputLimitExceeded: run.outputLimitExceeded,
        memoryExceeded: run.memoryExceeded,
      });
      await store.saveAnswerOutputGrade(answer.id, {
        expectedInput: expected.expectedInput,
        expectedOutput: expected.expectedOutput,
        actualOutput: String(run.stdout || "").slice(0, MAX_OUTPUT_TEXT_LENGTH),
        outputStatus: outcome.outputStatus,
        codeScore: outcome.codeScore,
      });
    } catch (err) {
      // LLM/runner gagal: biarkan skor kode null, jangan ganggu submit.
      console.warn(
        `[onsite] auto-grade output gagal untuk jawaban ${answer.id}:`,
        err.message
      );
    }
  }
}

const runningAttempts = new Map();

export function scheduleAttemptAutoGrade(attemptId) {
  const existing = runningAttempts.get(attemptId);
  if (existing) return existing;
  const job = runAttemptAutoGrade(attemptId)
    .catch((err) => {
      console.error(`[onsite] auto-grade attempt ${attemptId} error:`, err);
    })
    .finally(() => {
      runningAttempts.delete(attemptId);
    });
  runningAttempts.set(attemptId, job);
  return job;
}
