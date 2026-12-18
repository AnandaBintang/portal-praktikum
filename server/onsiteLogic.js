/**
 * Logika murni Asesmen Onsite: kode, validasi, timer, skor, integritas.
 * Tidak menyentuh database agar mudah diuji unit.
 */
import { isProdiAuthorized } from "./authLogic.js";

export const EDITOR_LANGUAGES = [
  { id: "go", label: "Go" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "sql", label: "SQL" },
  { id: "java", label: "Java" },
  { id: "cpp", label: "C++" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
];
export const ALLOWED_LANGUAGES = new Set(EDITOR_LANGUAGES.map((l) => l.id));
export const PROMPT_FORMATS = new Set(["rich", "markdown"]);
export const ASSESSMENT_MODES = new Set(["onsite", "takehome"]);

export const PRODI_CLASSES = {
  informatika: ["IF-50-REG-04"],
  "bisnis-digital": ["05-01", "05-02", "05-05"],
};

export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;

export const ASSESSMENT_STATUSES = new Set(["DRAFT", "LIVE", "CLOSED"]);
export const ATTEMPT_STATUSES = new Set(["IN_PROGRESS", "SUBMITTED", "VALIDATED"]);
export const CLIENT_INTEGRITY_EVENT_TYPES = new Set([
  "tab_hidden",
  "fullscreen_exit",
  "code_paste",
  "explanation_paste",
  "code_rapid_insert",
  "explanation_rapid_insert",
]);
export const SERVER_INTEGRITY_EVENT_TYPES = new Set(["explanation_style_flag"]);
export const INTEGRITY_EVENT_TYPES = new Set([
  ...CLIENT_INTEGRITY_EVENT_TYPES,
  ...SERVER_INTEGRITY_EVENT_TYPES,
]);

export const MAX_CODE_LENGTH = 100000;
export const MAX_EXPLANATION_LENGTH = 20000;
export const MAX_RUN_STDIN_LENGTH = 20000;
export const MAX_QUESTIONS = 50;
export const MAX_INTEGRITY_EVENTS = 1000;
export const MAX_INTEGRITY_SNIPPET = 300;

export const OUTPUT_STATUSES = new Set([
  "MATCH",
  "MISMATCH",
  "ERROR",
  "TIMEOUT",
  "UNSUPPORTED",
]);
// ponytail: hanya Go yang didukung autograde; tambah bahasa lain saat toolchain siap.
export const SUPPORTED_CODE_LANGUAGES = new Set(["go"]);
export const MAX_OUTPUT_TEXT_LENGTH = 50000;

export const RAPID_INSERT_WINDOW_MS = 1000;
export const RAPID_INSERT_MIN_CHARS = 120;
export const RAPID_SINGLE_INSERT_MIN_CHARS = 80;
export const SERVER_RAPID_WINDOW_MS = 4000;
export const SERVER_RAPID_MIN_CHARS = 100;

export function normalizeJoinCode(raw) {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function generateJoinCode(existingCodes = [], rng = Math.random) {
  const taken = new Set((existingCodes || []).map(normalizeJoinCode).filter(Boolean));
  for (let attempt = 0; attempt < 200; attempt += 1) {
    let code = "";
    for (let i = 0; i < JOIN_CODE_LENGTH; i += 1) {
      const idx = Math.floor(rng() * JOIN_CODE_ALPHABET.length);
      code += JOIN_CODE_ALPHABET[Math.max(0, Math.min(JOIN_CODE_ALPHABET.length - 1, idx))];
    }
    if (!taken.has(code)) return code;
  }
  throw new Error("Gagal membuat kode asesmen unik.");
}

function parseTargetClasses(raw, prodi) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [raw];
    } catch {
      list = raw.split(",");
    }
  }
  const cleaned = [...new Set(list.map((c) => String(c).trim()).filter(Boolean))];
  if (cleaned.includes("*")) return ["*"];

  const allowed = PRODI_CLASSES[prodi] || [];
  const invalid = cleaned.filter((c) => !allowed.includes(c));
  if (cleaned.length === 0) return { ok: false, message: "Pilih minimal satu kelas target." };
  if (invalid.length > 0) {
    return { ok: false, message: `Kelas target tidak valid untuk prodi ini: ${invalid.join(", ")}.` };
  }
  return { ok: true, targetClasses: cleaned };
}

export function validateAssessmentInput(input = {}) {
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, message: "Judul asesmen wajib diisi." };
  if (title.length > 300) return { ok: false, message: "Judul asesmen maksimal 300 karakter." };

  const instructions = String(input.instructions ?? "");
  if (instructions.length > 20000) {
    return { ok: false, message: "Instruksi asesmen maksimal 20.000 karakter." };
  }

  const prodi = String(input.prodi || "informatika").trim();
  if (!PRODI_CLASSES[prodi]) {
    return { ok: false, message: "Program studi asesmen tidak valid." };
  }

  const parsedClasses = parseTargetClasses(input.targetClasses, prodi);
  if (!parsedClasses.ok) return parsedClasses;

  const mode = String(input.mode || "onsite").trim().toLowerCase();
  if (!ASSESSMENT_MODES.has(mode)) {
    return { ok: false, message: "Mode asesmen tidak valid." };
  }

  const durationRaw = Number(input.durationMinutes);
  if (!Number.isInteger(durationRaw) || durationRaw < 1 || durationRaw > 600) {
    return { ok: false, message: "Durasi asesmen harus bilangan bulat 1 sampai 600 menit." };
  }

  let deadlineAt = null;
  if (mode === "takehome") {
    deadlineAt = toIsoOrNull(input.deadlineAt ?? input.endsAt);
    if (!deadlineAt) {
      return { ok: false, message: "Deadline asesmen take-home wajib diisi." };
    }
  }

  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    return { ok: false, message: "Asesmen wajib memiliki minimal satu soal." };
  }
  if (input.questions.length > MAX_QUESTIONS) {
    return { ok: false, message: `Jumlah soal maksimal ${MAX_QUESTIONS}.` };
  }

  const questions = [];
  for (let i = 0; i < input.questions.length; i += 1) {
    const q = input.questions[i] || {};
    const prompt = String(q.prompt || "").trim();
    const promptFormat = String(q.promptFormat || "markdown").trim().toLowerCase();
    if (!PROMPT_FORMATS.has(promptFormat)) {
      return { ok: false, message: `Format teks soal nomor ${i + 1} tidak didukung.` };
    }
    const promptPlain =
      promptFormat === "rich"
        ? prompt.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim()
        : prompt;
    if (!promptPlain) {
      return { ok: false, message: `Teks soal nomor ${i + 1} wajib diisi.` };
    }
    if (prompt.length > 20000) {
      return { ok: false, message: `Teks soal nomor ${i + 1} maksimal 20.000 karakter.` };
    }

    const language = String(q.language || "go").trim().toLowerCase();
    if (!ALLOWED_LANGUAGES.has(language)) {
      return { ok: false, message: `Bahasa soal nomor ${i + 1} tidak didukung.` };
    }

    const starterCode = String(q.starterCode ?? "");
    if (starterCode.length > 50000) {
      return { ok: false, message: `Kode awal soal nomor ${i + 1} maksimal 50.000 karakter.` };
    }

    const pointsRaw = q.points === undefined || q.points === "" ? 10 : Number(q.points);
    if (!Number.isFinite(pointsRaw) || pointsRaw <= 0 || pointsRaw > 100) {
      return { ok: false, message: `Poin soal nomor ${i + 1} harus di antara 0 dan 100.` };
    }
    const points = Math.round(pointsRaw * 10) / 10;
    if (points <= 0) {
      return { ok: false, message: `Poin soal nomor ${i + 1} minimal 0.1.` };
    }

    questions.push({
      position: i + 1,
      prompt,
      promptFormat,
      language,
      starterCode,
      points,
    });
  }

  return {
    ok: true,
    data: {
      title,
      instructions,
      prodi,
      mode,
      targetClasses: parsedClasses.targetClasses,
      durationMinutes: durationRaw,
      ...(mode === "takehome" ? { deadlineAt } : {}),
      questions,
    },
  };
}

export function validateAssessmentMetadataInput(input = {}) {
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, message: "Judul asesmen wajib diisi." };
  if (title.length > 300) return { ok: false, message: "Judul asesmen maksimal 300 karakter." };

  const instructions = String(input.instructions ?? "");
  if (instructions.length > 20000) {
    return { ok: false, message: "Instruksi asesmen maksimal 20.000 karakter." };
  }

  const data = { title, instructions };
  if (input.deadlineAt !== undefined && input.deadlineAt !== null && input.deadlineAt !== "") {
    const deadlineAt = toIsoOrNull(input.deadlineAt);
    if (!deadlineAt) {
      return { ok: false, message: "Deadline asesmen tidak valid." };
    }
    data.deadlineAt = deadlineAt;
  }
  return { ok: true, data };
}

export function canManageClasses(user, prodi, targetClasses) {
  if (!user || !["admin", "asprak", "dosen"].includes(user.role)) return false;
  if (!isProdiAuthorized(user, prodi)) return false;
  if (user.assignedClasses?.includes("*")) return true;
  const assigned = user.assignedClasses || [];
  const targets = Array.isArray(targetClasses) ? targetClasses : [];
  if (targets.length === 0 || targets.includes("*")) return false;
  return targets.every((cls) => assigned.includes(cls));
}

export function canManageAssessment(user, assessment) {
  if (!user || !["admin", "asprak", "dosen"].includes(user.role)) return false;
  if (!assessment) return false;
  if (!isProdiAuthorized(user, assessment.prodi)) return false;
  if (user.assignedClasses?.includes("*")) return true;
  const assigned = user.assignedClasses || [];
  const targets = Array.isArray(assessment.targetClasses) ? assessment.targetClasses : [];
  if (targets.length === 0) return false;
  if (targets.includes("*")) return assigned.length > 0;
  return targets.some((cls) => assigned.includes(cls));
}

export function resolveTargetClasses(prodi, targetClasses) {
  if (Array.isArray(targetClasses) && targetClasses.includes("*")) {
    return [...(PRODI_CLASSES[prodi] || [])];
  }
  return Array.isArray(targetClasses) ? targetClasses : [];
}

export function isStudentEligible(student, assessment) {
  if (!student || !assessment) return false;
  const targets = resolveTargetClasses(assessment.prodi, assessment.targetClasses);
  return targets.includes(student.class);
}

function toMs(value) {
  if (value instanceof Date) return value.getTime();
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

export function toIsoOrNull(value) {
  if (!value) return null;
  const ms = toMs(value);
  if (!ms) return null;
  return new Date(ms).toISOString();
}

export function computeEndsAt(startedAt, durationMinutes) {
  return new Date(toMs(startedAt) + Number(durationMinutes) * 60000).toISOString();
}

export function extendEndsAt(currentEndsAt, extraMinutes, now = new Date()) {
  const extra = Number(extraMinutes);
  const base = Math.max(toMs(currentEndsAt), toMs(now));
  return new Date(base + extra * 60000).toISOString();
}

export function isAssessmentExpired(assessment, now = new Date()) {
  if (!assessment?.endsAt) return false;
  return toMs(now) >= toMs(assessment.endsAt);
}

export function isAssessmentActive(assessment, now = new Date()) {
  if (!assessment || assessment.status !== "LIVE") return false;
  if (!assessment.startedAt || !assessment.endsAt) return false;
  const t = toMs(now);
  return t >= toMs(assessment.startedAt) && t < toMs(assessment.endsAt);
}

export function remainingSeconds(endsAt, now = new Date()) {
  if (!endsAt) return 0;
  return Math.max(0, Math.floor((toMs(endsAt) - toMs(now)) / 1000));
}

/**
 * Batas akhir satu Percobaan. Onsite memakai batas global asesmen; take-home
 * memakai durasi per Percobaan yang dipotong oleh Deadline asesmen.
 */
export function attemptEndsAt(assessment, attempt) {
  if (!assessment?.endsAt) return null;
  if (assessment.mode !== "takehome") return assessment.endsAt;
  if (!attempt?.startedAt) return assessment.endsAt;
  if (!(Number(assessment.durationMinutes) > 0)) return assessment.endsAt;
  const personalEnd = computeEndsAt(attempt.startedAt, assessment.durationMinutes);
  return toMs(personalEnd) < toMs(assessment.endsAt) ? personalEnd : assessment.endsAt;
}

export function isAttemptActive(assessment, attempt, now = new Date()) {
  if (!assessment || assessment.status !== "LIVE") return false;
  if (!attempt || attempt.status !== "IN_PROGRESS") return false;
  if (assessment.mode === "takehome") {
    if (!attempt.startedAt) return false;
    const t = toMs(now);
    const start = toMs(attempt.startedAt);
    const end = toMs(attemptEndsAt(assessment, attempt));
    return t >= start && t < end;
  }
  return isAssessmentActive(assessment, now);
}

export function effectiveSubmittedAt(assessment, now = new Date(), attempt = null) {
  const end = attempt ? attemptEndsAt(assessment, attempt) : assessment?.endsAt;
  if (end && toMs(now) >= toMs(end)) {
    return new Date(toMs(end)).toISOString();
  }
  return new Date(toMs(now)).toISOString();
}

export function validateAutosavePayload(payload = {}) {
  if (typeof payload.code !== "string" || typeof payload.explanation !== "string") {
    return { ok: false, message: "Kode dan penjelasan harus berupa teks." };
  }
  if (payload.code.length > MAX_CODE_LENGTH) {
    return { ok: false, message: "Kode jawaban terlalu panjang." };
  }
  if (payload.explanation.length > MAX_EXPLANATION_LENGTH) {
    return { ok: false, message: "Penjelasan jawaban terlalu panjang." };
  }
  return { ok: true, code: payload.code, explanation: payload.explanation };
}

export function isValidScore(value) {
  if (value === null || value === undefined || value === "") return false;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100;
}

export function computeQuestionScore(codeScore, explanationScore) {
  const avg = (Number(codeScore) + Number(explanationScore)) / 2;
  return Math.round(avg * 10) / 10;
}

/**
 * Nilai akhir berbobot poin. Setiap soal harus punya skor kode & penjelasan.
 * Mengembalikan null bila ada skor yang belum lengkap/tidak valid.
 */
export function computeFinalScore(questions, scoreByQuestionId) {
  let weighted = 0;
  let totalPoints = 0;
  for (const q of questions || []) {
    const score = scoreByQuestionId instanceof Map
      ? scoreByQuestionId.get(q.id)
      : scoreByQuestionId?.[q.id];
    if (!score || !isValidScore(score.codeScore) || !isValidScore(score.explanationScore)) {
      return null;
    }
    const points = Number(q.points) || 0;
    const qScore = (Number(score.codeScore) + Number(score.explanationScore)) / 2;
    weighted += qScore * points;
    totalPoints += points;
  }
  if (totalPoints <= 0) return 0;
  return Math.round((weighted / totalPoints) * 10) / 10;
}

export function validateReviewScores(questions, answerScores) {
  const byQuestion = new Map();
  for (const item of answerScores || []) {
    if (item && item.questionId) byQuestion.set(item.questionId, item);
  }
  for (let i = 0; i < (questions || []).length; i += 1) {
    const q = questions[i];
    const item = byQuestion.get(q.id);
    if (!item) return { ok: false, message: `Skor soal nomor ${i + 1} belum diisi.` };
    if (!isValidScore(item.codeScore) || !isValidScore(item.explanationScore)) {
      return {
        ok: false,
        message: `Skor kode dan skor penjelasan soal nomor ${i + 1} wajib diisi (0-100).`,
      };
    }
  }
  return { ok: true };
}

export function makeIntegrityEvent(type, at = new Date(), extra = {}) {
  if (!INTEGRITY_EVENT_TYPES.has(type)) return null;
  return { ...extra, type, at: new Date(toMs(at)).toISOString() };
}

function normalizeIntegrityDetail(payload = {}) {
  const detail = {};
  const questionId =
    typeof payload.questionId === "string" ? payload.questionId.trim() : "";
  if (questionId && questionId.length <= 80) {
    detail.questionId = questionId;
  }
  const lineStart = Number(payload.lineStart);
  const lineEnd = Number(payload.lineEnd);
  if (Number.isInteger(lineStart) && lineStart >= 1 && lineStart <= 1000000) {
    detail.lineStart = lineStart;
    if (Number.isInteger(lineEnd) && lineEnd >= lineStart && lineEnd <= 1000000) {
      detail.lineEnd = lineEnd;
    }
  }
  if (typeof payload.snippet === "string") {
    const cleaned = payload.snippet
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .slice(0, MAX_INTEGRITY_SNIPPET);
    if (cleaned.trim()) detail.snippet = cleaned;
  }
  return detail;
}

export function makeClientIntegrityEvent(payload = {}, at = new Date()) {
  const type = payload?.type;
  if (!CLIENT_INTEGRITY_EVENT_TYPES.has(type)) return null;
  if (type === "tab_hidden" || type === "fullscreen_exit") {
    return makeIntegrityEvent(type, at);
  }
  if (type === "code_paste" || type === "explanation_paste") {
    const field = type === "code_paste" ? "code" : "explanation";
    const max = field === "code" ? MAX_CODE_LENGTH : MAX_EXPLANATION_LENGTH;
    const chars = Number(payload.chars);
    if (!Number.isInteger(chars) || chars < 1 || chars > max) return null;
    return makeIntegrityEvent(type, at, {
      field,
      chars,
      ...normalizeIntegrityDetail(payload),
    });
  }
  const field = type === "code_rapid_insert" ? "code" : "explanation";
  const max = field === "code" ? MAX_CODE_LENGTH : MAX_EXPLANATION_LENGTH;
  const addedChars = Number(payload.addedChars);
  const windowMs = Number(payload.windowMs);
  if (!Number.isInteger(addedChars) || addedChars < 1 || addedChars > max) return null;
  if (!Number.isInteger(windowMs) || windowMs < 1 || windowMs > 60000) return null;
  return makeIntegrityEvent(type, at, {
    field,
    addedChars,
    windowMs,
    source: "client",
    ...normalizeIntegrityDetail(payload),
  });
}

export function appendIntegrityEvent(events, event) {
  const current = Array.isArray(events) ? events.filter(Boolean) : [];
  if (!event) return current;
  const next = [...current, event];
  return next.length > MAX_INTEGRITY_EVENTS ? next.slice(-MAX_INTEGRITY_EVENTS) : next;
}

export function estimateAddedChars(before, after) {
  const a = String(before || "");
  const b = String(after || "");
  if (a === b) return 0;
  let start = 0;
  const maxStart = Math.min(a.length, b.length);
  while (start < maxStart && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  return Math.max(0, endB - start + 1);
}

/**
 * Detail segmen yang ditambahkan: jumlah karakter, rentang baris (1-based),
 * dan cuplikan teks. Dipakai untuk event lonjakan sisi server.
 */
export function describeTextChange(before, after, maxSnippet = MAX_INTEGRITY_SNIPPET) {
  const a = String(before || "");
  const b = String(after || "");
  if (a === b) return { addedChars: 0 };
  let start = 0;
  const maxStart = Math.min(a.length, b.length);
  while (start < maxStart && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  const addedChars = Math.max(0, endB - start + 1);
  if (addedChars === 0) return { addedChars: 0 };
  const inserted = b.slice(start, endB + 1);
  const lineStart = b.slice(0, start).split("\n").length;
  const lineEnd = lineStart + (inserted.match(/\n/g) || []).length;
  return {
    addedChars,
    lineStart,
    lineEnd,
    snippet: inserted.slice(0, Math.max(0, maxSnippet)),
  };
}

export function isRapidInsertion(
  addedChars,
  windowMs,
  { single = false, server = false } = {}
) {
  const chars = Number(addedChars);
  const ms = Number(windowMs);
  if (!Number.isFinite(chars) || chars <= 0) return false;
  if (single && chars >= RAPID_SINGLE_INSERT_MIN_CHARS) return true;
  if (!Number.isFinite(ms) || ms < 0) return false;
  if (server) {
    return chars >= SERVER_RAPID_MIN_CHARS && ms <= SERVER_RAPID_WINDOW_MS;
  }
  return chars >= RAPID_INSERT_MIN_CHARS && ms <= RAPID_INSERT_WINDOW_MS;
}

const FORMAL_CONNECTORS = [
  "selain itu",
  "oleh karena itu",
  "dengan demikian",
  "secara keseluruhan",
  "pendekatan ini",
  "hal ini",
  "dalam konteks",
  "tujuan dari",
  "memungkinkan",
  "sangat penting",
  "berdasarkan",
  "di sisi lain",
  "sebagai kesimpulan",
  "pada akhirnya",
  "tidak hanya",
  "namun demikian",
  "lebih lanjut",
  "perlu diperhatikan",
  "adalah sebagai berikut",
  "implementasi ini",
];

/**
 * Heuristik gaya penjelasan formal/AI-like. Pasif: hanya indikasi untuk ditinjau.
 * ponytail: heuristik deterministik; upgrade dengan model klasifikasi bila data review terkumpul.
 */
export function analyzeExplanationStyle(text) {
  const raw = String(text || "").trim();
  if (raw.length < 80) return { flagged: false, score: 0, reasons: [] };

  const lower = raw.toLowerCase();
  const reasons = [];
  let score = 0;

  const emDashCount = (raw.match(/—/g) || []).length;
  if (emDashCount > 0) {
    score += emDashCount >= 2 ? 2 : 1;
    reasons.push("em_dash");
  }

  const connectorCount = FORMAL_CONNECTORS.filter((phrase) => lower.includes(phrase)).length;
  if (connectorCount >= 2) {
    score += 2;
    reasons.push("formal_connectors");
  }

  const sentenceWords = raw
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.split(/\s+/).filter(Boolean).length)
    .filter((n) => n > 0);
  if (sentenceWords.length >= 3) {
    const avg = sentenceWords.reduce((sum, n) => sum + n, 0) / sentenceWords.length;
    const variance =
      sentenceWords.reduce((sum, n) => sum + (n - avg) ** 2, 0) / sentenceWords.length;
    const cv = Math.sqrt(variance) / avg;
    if (avg >= 10 && cv < 0.25) {
      score += 1;
      reasons.push("uniform_sentences");
    }
  }

  const bulletLines = raw
    .split(/\r?\n/)
    .filter((line) => /^\s*(?:[-*•]|\d+[.)])\s+/.test(line)).length;
  if (bulletLines >= 2) {
    score += 1;
    reasons.push("bullet_structure");
  }

  return {
    flagged: score >= 3 && reasons.length >= 2,
    score,
    reasons,
  };
}

export function normalizeProgramOutput(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

/**
 * Parse respons LLM 9router yang mengekstrak input & output yang diharapkan
 * dari deskripsi soal.
 */
export function parseExpectedIoResponse(content) {
  const text = String(content || "");
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const hasInput = "expected_input" in parsed || "expectedInput" in parsed;
  const hasOutput = "expected_output" in parsed || "expectedOutput" in parsed;
  if (!hasInput && !hasOutput) return null;
  const clip = (value) => {
    if (value === null || value === undefined) return "";
    return String(value).slice(0, MAX_OUTPUT_TEXT_LENGTH);
  };
  return {
    expectedInput: clip(parsed.expected_input ?? parsed.expectedInput),
    expectedOutput: clip(parsed.expected_output ?? parsed.expectedOutput),
  };
}

/**
 * Tentukan status output dan skor kode dari hasil eksekusi Go asli.
 * MATCH = 100; MISMATCH/ERROR/TIMEOUT = 0.
 */
export function evaluateExecutionOutput({
  expectedOutput = "",
  actualOutput = "",
  exitCode = 0,
  timedOut = false,
  outputLimitExceeded = false,
  memoryExceeded = false,
} = {}) {
  if (timedOut) return { outputStatus: "TIMEOUT", codeScore: 0 };
  if (outputLimitExceeded || memoryExceeded || exitCode !== 0) {
    return { outputStatus: "ERROR", codeScore: 0 };
  }
  const match =
    normalizeProgramOutput(expectedOutput) === normalizeProgramOutput(actualOutput);
  return { outputStatus: match ? "MATCH" : "MISMATCH", codeScore: match ? 100 : 0 };
}
