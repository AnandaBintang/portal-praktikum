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

export const PRODI_CLASSES = {
  informatika: ["IF-50-REG-04"],
  "bisnis-digital": ["05-01", "05-02", "05-05"],
};

export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;

export const ASSESSMENT_STATUSES = new Set(["DRAFT", "LIVE", "CLOSED"]);
export const ATTEMPT_STATUSES = new Set(["IN_PROGRESS", "SUBMITTED", "VALIDATED"]);
export const INTEGRITY_EVENT_TYPES = new Set(["tab_hidden", "fullscreen_exit"]);

export const MAX_CODE_LENGTH = 100000;
export const MAX_EXPLANATION_LENGTH = 20000;
export const MAX_QUESTIONS = 50;
export const MAX_INTEGRITY_EVENTS = 1000;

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

  const durationRaw = Number(input.durationMinutes);
  if (!Number.isInteger(durationRaw) || durationRaw < 1 || durationRaw > 600) {
    return { ok: false, message: "Durasi asesmen harus bilangan bulat 1 sampai 600 menit." };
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
    if (!prompt) {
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
      targetClasses: parsedClasses.targetClasses,
      durationMinutes: durationRaw,
      questions,
    },
  };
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

export function effectiveSubmittedAt(assessment, now = new Date()) {
  if (assessment?.endsAt && toMs(now) >= toMs(assessment.endsAt)) {
    return new Date(toMs(assessment.endsAt)).toISOString();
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

export function makeIntegrityEvent(type, at = new Date()) {
  if (!INTEGRITY_EVENT_TYPES.has(type)) return null;
  return { type, at: new Date(toMs(at)).toISOString() };
}

export function appendIntegrityEvent(events, event) {
  const current = Array.isArray(events) ? events.filter(Boolean) : [];
  if (!event) return current;
  const next = [...current, event];
  return next.length > MAX_INTEGRITY_EVENTS ? next.slice(-MAX_INTEGRITY_EVENTS) : next;
}
