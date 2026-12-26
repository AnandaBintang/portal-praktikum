import express from "express";
import { asyncHandler as wrap } from "./http.js";
import { loadStudents } from "./mysqlRead.js";
import { requireManager } from "./sessions.js";
import { authenticateStudent } from "./studentPins.js";
import { notifyOnsiteGraded } from "./notifications.js";
import { createLoginThrottle } from "./loginThrottle.js";
import * as store from "./onsiteStore.js";
import { scheduleAttemptAutoGrade } from "./onsiteGrader.js";
import { runGoProgram, RunnerUnavailableError } from "./onsiteRunner.js";
import { attemptRunRate, RunnerBusyError } from "./runnerLimits.js";
import { issueAttemptToken, verifyAttemptToken } from "./attemptTokens.js";
import { stopAssessmentTerminals, stopAttemptTerminals } from "./onsiteTerminal.js";
import {
  analyzeExplanationStyle,
  appendIntegrityEvent,
  attemptEndsAt,
  canManageAssessment,
  canManageClasses,
  computeEndsAt,
  computeFinalScore,
  describeTextChange,
  effectiveSubmittedAt,
  extendEndsAt,
  generateJoinCode,
  isAssessmentActive,
  isAssessmentExpired,
  isAttemptActive,
  isRapidInsertion,
  isStudentEligible,
  isValidScore,
  makeClientIntegrityEvent,
  MAX_CODE_LENGTH,
  MAX_RUN_STDIN_LENGTH,
  needsAnswerAutoGrade,
  normalizeJoinCode,
  remainingSeconds,
  resolveTargetClasses,
  SUPPORTED_CODE_LANGUAGES,
  validateAssessmentInput,
  validateAssessmentMetadataInput,
  validateAutosavePayload,
  validateReviewScores,
} from "./onsiteLogic.js";

const router = express.Router();

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Tebakan Kode Asesmen: 30 kode salah per IP per 15 menit. Pencarian yang benar tidak dihitung
// (satu lab bisa berbagi satu IP).
const codeGuessThrottle = createLoginThrottle({ maxPerAccount: Infinity, maxPerIp: 30 });

function guardCodeGuess(req) {
  const wait = codeGuessThrottle.attempt("kode", req.ip);
  if (wait > 0) throw httpError(429, "Terlalu banyak percobaan kode. Coba lagi beberapa menit lagi.");
}

/** Aksi mahasiswa pada Percobaan wajib membawa token (header X-Attempt-Token) yang diterbitkan saat join. */
async function requireAttemptToken(req, _res, next) {
  if (!(await verifyAttemptToken(req.params.attemptId, req.get("x-attempt-token")))) {
    throw httpError(401, "Sesi Percobaan tidak valid. Masuk ulang dengan Kode Asesmen, NIM, dan PIN.");
  }
  req.attempt = await store.getAttemptById(req.params.attemptId);
  next();
}

const nowWholeSecond = () => new Date(Math.floor(Date.now() / 1000) * 1000);

function upsertExplanationStyleEvent(events, questionId, analysis, now) {
  const list = Array.isArray(events) ? events : [];
  const index = list.findIndex(
    (ev) => ev?.type === "explanation_style_flag" && ev.questionId === questionId
  );
  if (!analysis.flagged) {
    return index === -1 ? list : list.filter((_, i) => i !== index);
  }
  const reasonKey = analysis.reasons.join(",");
  if (index >= 0) {
    const current = list[index];
    if (
      current.score === analysis.score &&
      (current.reasons || []).join(",") === reasonKey
    ) {
      return list;
    }
    const copy = [...list];
    copy[index] = {
      type: "explanation_style_flag",
      at: now.toISOString(),
      questionId,
      field: "explanation",
      score: analysis.score,
      reasons: analysis.reasons,
    };
    return copy;
  }
  return appendIntegrityEvent(list, {
    type: "explanation_style_flag",
    at: now.toISOString(),
    questionId,
    field: "explanation",
    score: analysis.score,
    reasons: analysis.reasons,
  });
}

function hasRecentInputEvent(events, field, now, windowMs) {
  const cutoff = Math.max(5000, windowMs + 2000);
  const nowMs = now.getTime();
  return (events || []).some((ev) => {
    if (!ev || ev.field !== field) return false;
    if (ev.type !== `${field}_paste` && ev.type !== `${field}_rapid_insert`) return false;
    const at = new Date(ev.at).getTime();
    return Number.isFinite(at) && Math.abs(nowMs - at) <= cutoff;
  });
}

function withRapidInsertEvent(
  events,
  field,
  addedChars,
  windowMs,
  now,
  detail = {}
) {
  if (!isRapidInsertion(addedChars, windowMs, { server: true })) return events;
  if (hasRecentInputEvent(events, field, now, windowMs)) return events;
  return appendIntegrityEvent(events, {
    type: `${field}_rapid_insert`,
    at: now.toISOString(),
    field,
    addedChars,
    windowMs,
    source: "server",
    ...detail,
  });
}

/** Pengelola dari sesi (req.user, diisi requireManager) harus berwenang atas asesmen ini. */
function assertCanManage(req, assessment) {
  if (!canManageAssessment(req.user, assessment)) {
    throw httpError(403, "Anda tidak berwenang mengelola asesmen ini.");
  }
  return req.user;
}

function buildAssessmentPayload(assessmentLikeInput, questionIds = null) {
  const parsed = validateAssessmentInput(assessmentLikeInput);
  if (!parsed.ok) throw httpError(400, parsed.message);
  return {
    ...parsed.data,
    questions: parsed.data.questions.map((q, idx) => ({
      ...q,
      id: questionIds ? questionIds[idx] : store.newOnsiteId("oq"),
    })),
  };
}

function sanitizeQuestionForStudent(q) {
  return {
    id: q.id,
    position: q.position,
    prompt: q.prompt,
    promptFormat: q.promptFormat,
    language: q.language,
    starterCode: q.starterCode,
    points: q.points,
  };
}

function sanitizeAnswerForStudent(a) {
  return {
    questionId: a.questionId,
    code: a.code,
    explanation: a.explanation,
    updatedAt: a.updatedAt,
  };
}

function liveAttemptPayload(assessment, attempt, answers, now) {
  return {
    submitted: false,
    serverNow: now.toISOString(),
    assessment: {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      mode: assessment.mode,
      durationMinutes: assessment.durationMinutes,
      startedAt: assessment.startedAt,
      endsAt: attemptEndsAt(assessment, attempt) || assessment.endsAt,
      serverNow: now.toISOString(),
    },
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      lastSavedAt: attempt.lastSavedAt,
      submittedAt: attempt.submittedAt,
    },
    questions: assessment.questions.map(sanitizeQuestionForStudent),
    answers: answers.map(sanitizeAnswerForStudent),
  };
}

function submittedAttemptPayload(assessment, attempt, now) {
  return {
    submitted: true,
    serverNow: now.toISOString(),
    assessment: {
      id: assessment.id,
      title: assessment.title,
      endsAt: assessment.endsAt,
    },
    attempt: {
      id: attempt.id,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
    },
  };
}

async function submitAttemptAndAutoGrade(attempt, submittedAt) {
  const submitted = await store.submitAttempt(attempt.id, submittedAt);
  if (submitted) {
    stopAttemptTerminals(attempt.id);
    scheduleAttemptAutoGrade(attempt.id);
  }
  return submitted;
}

async function finalizeAttemptIfNeeded(assessment, attempt, now) {
  if (!attempt || attempt.status !== "IN_PROGRESS") return attempt;
  if (isAttemptActive(assessment, attempt, now)) return attempt;
  await submitAttemptAndAutoGrade(attempt, effectiveSubmittedAt(assessment, now, attempt));
  return store.getAttemptById(attempt.id);
}

async function finalizeExpiredAttemptsForAssessment(assessment, now) {
  if (assessment.status !== "LIVE") return;
  const currentAttempts = await store.listAttemptsByAssessment(assessment.id);
  for (const attempt of currentAttempts) {
    if (attempt.status === "IN_PROGRESS" && !isAttemptActive(assessment, attempt, now)) {
      await submitAttemptAndAutoGrade(attempt, effectiveSubmittedAt(assessment, now, attempt));
    }
  }
}

async function assessmentWithStats(assessment, now) {
  await finalizeExpiredAttemptsForAssessment(assessment, now);
  const attempts = await store.listAttemptsByAssessment(assessment.id);
  return {
    ...assessment,
    serverNow: now.toISOString(),
    isExpired: assessment.status === "LIVE" ? isAssessmentExpired(assessment, now) : false,
    remainingSeconds:
      assessment.status === "LIVE"
        ? remainingSeconds(assessment.endsAt, now)
        : 0,
    stats: {
      totalAttempts: attempts.length,
      inProgress: attempts.filter((a) => a.status === "IN_PROGRESS").length,
      submitted: attempts.filter((a) => a.status === "SUBMITTED").length,
      validated: attempts.filter((a) => a.status === "VALIDATED").length,
    },
  };
}

async function reviewDetail(assessment, attempt) {
  const answers = await store.listAnswersByAttempt(attempt.id);
  return {
    assessment: {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      prodi: assessment.prodi,
      mode: assessment.mode,
      durationMinutes: assessment.durationMinutes,
      startedAt: assessment.startedAt,
      endsAt: assessment.endsAt,
      status: assessment.status,
    },
    attempt,
    questions: assessment.questions,
    answers,
  };
}

function parseScoreInput(value, label) {
  if (value === null || value === undefined || value === "") return null;
  if (!isValidScore(value)) {
    throw httpError(400, `${label} harus berada di rentang 0-100.`);
  }
  return Math.round(Number(value) * 10) / 10;
}

// ── STUDENT PUBLIC ROUTES ──

router.get(
  "/code/:code",
  wrap(async (req, res) => {
    const code = normalizeJoinCode(req.params.code);
    if (!code) throw httpError(400, "Kode asesmen wajib diisi.");
    guardCodeGuess(req);
    const assessment = await store.getAssessmentByCode(code);
    if (!assessment) throw httpError(404, "Kode asesmen tidak ditemukan.");
    codeGuessThrottle.success("kode", req.ip);
    if (assessment.status === "DRAFT") throw httpError(409, "Asesmen belum dimulai.");
    if (assessment.status === "CLOSED") throw httpError(409, "Asesmen sudah ditutup.");
    const now = new Date();
    if (!isAssessmentActive(assessment, now)) {
      throw httpError(410, "Waktu asesmen telah habis.");
    }

    res.json({
      success: true,
      data: {
        assessment: {
          title: assessment.title,
          instructions: assessment.instructions,
          prodi: assessment.prodi,
          mode: assessment.mode,
          targetClasses: assessment.targetClasses,
          classes: resolveTargetClasses(assessment.prodi, assessment.targetClasses),
          durationMinutes: assessment.durationMinutes,
          startedAt: assessment.startedAt,
          endsAt: assessment.endsAt,
          serverNow: now.toISOString(),
        },
      },
    });
  })
);

router.post(
  "/join",
  wrap(async (req, res) => {
    const code = normalizeJoinCode(req.body?.code);
    if (!code) throw httpError(400, "Kode asesmen wajib diisi.");

    guardCodeGuess(req);
    const assessment = await store.getAssessmentByCode(code);
    if (!assessment) throw httpError(404, "Kode asesmen tidak ditemukan.");
    codeGuessThrottle.success("kode", req.ip);

    // Identitas dibuktikan dengan NIM + PIN (throttle dan pesan galat sama dengan route mahasiswa lain).
    const verified = await authenticateStudent(req, res, req.body?.nim, req.body?.pin);
    if (!verified) return;
    const students = await loadStudents();
    const student = students.find((s) => String(s.nim) === verified.nim);
    if (!student) throw httpError(401, "NIM atau PIN salah. Jika belum menerima PIN, hubungi asisten praktikum.");
    if (!isStudentEligible(student, assessment)) {
      throw httpError(403, "NIM Anda tidak termasuk kelas target asesmen ini.");
    }

    const now = new Date();
    let attempt = await store.getAttemptByStudent(assessment.id, student.nim);

    if (!attempt) {
      if (assessment.status === "DRAFT") throw httpError(409, "Asesmen belum dimulai.");
      if (assessment.status === "CLOSED") throw httpError(409, "Asesmen sudah ditutup.");
      if (!isAssessmentActive(assessment, now)) {
        throw httpError(410, "Waktu asesmen telah habis.");
      }
      try {
        attempt = await store.createAttemptWithAnswers(
          assessment,
          student,
          assessment.questions,
          now
        );
      } catch (err) {
        if (err?.code === "ER_DUP_ENTRY") {
          attempt = await store.getAttemptByStudent(assessment.id, student.nim);
        } else {
          throw err;
        }
      }
    }

    if (!attempt) throw httpError(500, "Gagal membuat percobaan asesmen.");

    attempt = await finalizeAttemptIfNeeded(assessment, attempt, now);
    const attemptToken = await issueAttemptToken(attempt.id);
    if (attempt.status === "IN_PROGRESS") {
      const answers = await store.listAnswersByAttempt(attempt.id);
      return res.json({
        success: true,
        data: { ...liveAttemptPayload(assessment, attempt, answers, now), attemptToken },
      });
    }

    return res.json({
      success: true,
      data: { ...submittedAttemptPayload(assessment, attempt, now), attemptToken },
    });
  })
);

// Lanjutkan Percobaan (muat ulang halaman) dengan token yang sama; tidak menerbitkan token baru.
router.post(
  "/attempts/:attemptId/resume",
  wrap(requireAttemptToken),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.attempt.assessmentId);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    const now = new Date();
    const attempt = await finalizeAttemptIfNeeded(assessment, req.attempt, now);
    if (attempt.status === "IN_PROGRESS") {
      const answers = await store.listAnswersByAttempt(attempt.id);
      return res.json({ success: true, data: liveAttemptPayload(assessment, attempt, answers, now) });
    }
    return res.json({ success: true, data: submittedAttemptPayload(assessment, attempt, now) });
  })
);

router.put(
  "/attempts/:attemptId/answers/:questionId",
  wrap(requireAttemptToken),
  wrap(async (req, res) => {
    const attempt = req.attempt;
    const assessment = await store.getAssessmentById(attempt.assessmentId);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");

    if (attempt.status !== "IN_PROGRESS") {
      throw httpError(409, "Jawaban sudah dikumpulkan dan tidak dapat diubah.");
    }

    const now = new Date();
    if (!isAttemptActive(assessment, attempt, now)) {
      await submitAttemptAndAutoGrade(attempt, effectiveSubmittedAt(assessment, now, attempt));
      throw httpError(409, "Waktu asesmen telah habis. Jawaban terakhir telah dikumpulkan.");
    }

    const questionExists = assessment.questions.some((q) => q.id === req.params.questionId);
    if (!questionExists) throw httpError(404, "Soal tidak ditemukan pada asesmen ini.");

    const parsed = validateAutosavePayload(req.body || {});
    if (!parsed.ok) throw httpError(400, parsed.message);

    const question = assessment.questions.find((q) => q.id === req.params.questionId);
    const previousAnswer = await store.getAnswerByQuestion(attempt.id, req.params.questionId);
    const baselineMs = new Date(
      previousAnswer?.updatedAt || attempt.startedAt || now
    ).getTime();
    const windowMs = Number.isFinite(baselineMs)
      ? Math.max(1, now.getTime() - baselineMs)
      : 1;
    const previousCode = previousAnswer?.code || "";
    const codeBaseline = previousCode === "" ? question?.starterCode || "" : previousCode;
    const codeChange = describeTextChange(codeBaseline, parsed.code);
    const explanationChange = describeTextChange(
      previousAnswer?.explanation || "",
      parsed.explanation
    );

    const saved = await store.saveAnswer(
      attempt.id,
      req.params.questionId,
      parsed.code,
      parsed.explanation,
      now
    );
    if (!saved) throw httpError(404, "Jawaban soal tidak ditemukan.");

    const latestAttempt = (await store.getAttemptById(attempt.id)) || attempt;
    const currentEvents = latestAttempt.integrityEvents || [];
    let nextEvents = withRapidInsertEvent(
      currentEvents,
      "code",
      codeChange.addedChars,
      windowMs,
      now,
      {
        questionId: req.params.questionId,
        lineStart: codeChange.lineStart,
        lineEnd: codeChange.lineEnd,
        snippet: codeChange.snippet,
      }
    );
    nextEvents = withRapidInsertEvent(
      nextEvents,
      "explanation",
      explanationChange.addedChars,
      windowMs,
      now,
      {
        questionId: req.params.questionId,
        lineStart: explanationChange.lineStart,
        lineEnd: explanationChange.lineEnd,
        snippet: explanationChange.snippet,
      }
    );
    nextEvents = upsertExplanationStyleEvent(
      nextEvents,
      req.params.questionId,
      analyzeExplanationStyle(parsed.explanation),
      now
    );
    if (JSON.stringify(nextEvents) !== JSON.stringify(currentEvents)) {
      await store.saveIntegrityEvents(attempt.id, nextEvents);
    }

    res.json({
      success: true,
      data: { savedAt: now.toISOString(), serverNow: now.toISOString() },
    });
  })
);

router.post(
  "/attempts/:attemptId/run",
  wrap(requireAttemptToken),
  wrap(async (req, res) => {
    const attempt = req.attempt;
    const wait = attemptRunRate.hit(attempt.id);
    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));
      throw httpError(429, "Terlalu banyak permintaan jalankan kode. Tunggu sebentar.");
    }
    const assessment = await store.getAssessmentById(attempt.assessmentId);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    if (attempt.status !== "IN_PROGRESS") {
      throw httpError(409, "Jawaban sudah dikumpulkan dan tidak dapat dijalankan lagi.");
    }
    const now = new Date();
    if (!isAttemptActive(assessment, attempt, now)) {
      await submitAttemptAndAutoGrade(attempt, effectiveSubmittedAt(assessment, now, attempt));
      throw httpError(409, "Waktu asesmen telah habis. Jawaban terakhir telah dikumpulkan.");
    }
    const questionId = String(req.body?.questionId || "");
    const question = assessment.questions.find((q) => q.id === questionId);
    if (!question) throw httpError(404, "Soal tidak ditemukan pada asesmen ini.");
    if (!SUPPORTED_CODE_LANGUAGES.has(String(question.language || "").toLowerCase())) {
      throw httpError(400, "Runner hanya tersedia untuk soal berbahasa Go.");
    }
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (!code.trim()) throw httpError(400, "Tulis kode terlebih dahulu.");
    if (code.length > MAX_CODE_LENGTH) {
      throw httpError(400, "Kode jawaban terlalu panjang.");
    }
    const stdin = typeof req.body?.stdin === "string" ? req.body.stdin : "";
    if (stdin.length > MAX_RUN_STDIN_LENGTH) {
      throw httpError(400, "Input stdin maksimal 20.000 karakter.");
    }
    const startedAt = Date.now();
    try {
      const result = await runGoProgram({ code, stdin });
      res.json({
        success: true,
        data: {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          outputLimitExceeded: result.outputLimitExceeded,
          memoryExceeded: result.memoryExceeded,
          durationMs: Date.now() - startedAt,
        },
      });
    } catch (err) {
      if (err instanceof RunnerBusyError) {
        res.setHeader("Retry-After", "5");
        throw httpError(503, err.message);
      }
      if (err instanceof RunnerUnavailableError) {
        console.warn("[onsite] student run unavailable:", err.message);
        throw httpError(503, "Runner Go sedang tidak tersedia.");
      }
      throw err;
    }
  })
);

router.post(
  "/attempts/:attemptId/submit",
  wrap(requireAttemptToken),
  wrap(async (req, res) => {
    const attempt = req.attempt;
    const assessment = await store.getAssessmentById(attempt.assessmentId);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");

    let current = attempt;
    if (current.status === "IN_PROGRESS") {
      const now = new Date();
      const submittedAt = isAttemptActive(assessment, current, now)
        ? now.toISOString()
        : effectiveSubmittedAt(assessment, now, current);
      await submitAttemptAndAutoGrade(current, submittedAt);
      current = await store.getAttemptById(current.id);
    }

    res.json({
      success: true,
      data: {
        status: current.status,
        submittedAt: current.submittedAt,
        serverNow: new Date().toISOString(),
      },
    });
  })
);

router.post(
  "/attempts/:attemptId/events",
  wrap(requireAttemptToken),
  wrap(async (req, res) => {
    const attempt = req.attempt;
    if (attempt.status !== "IN_PROGRESS") {
      return res.json({ success: true, data: { ignored: true } });
    }
    const assessment = await store.getAssessmentById(attempt.assessmentId);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    const now = new Date();
    if (!isAttemptActive(assessment, attempt, now)) {
      return res.json({ success: true, data: { ignored: true } });
    }
    const event = makeClientIntegrityEvent(req.body || {}, now);
    if (!event) throw httpError(400, "Tipe atau payload event integritas tidak valid.");
    if (
      event.questionId &&
      !assessment.questions.some((q) => q.id === event.questionId)
    ) {
      throw httpError(400, "Soal event integritas tidak ditemukan.");
    }
    const nextEvents = appendIntegrityEvent(attempt.integrityEvents, event);
    await store.saveIntegrityEvents(attempt.id, nextEvents);
    res.json({ success: true, data: event });
  })
);

// ── MANAGER ROUTES ──

router.get(
  "/",
  wrap(requireManager),
  wrap(async (req, res) => {
    const user = req.user;
    const now = new Date();
    let assessments = await store.listAssessments();
    assessments = assessments.filter((a) => canManageAssessment(user, a));
    if (req.query.prodi) assessments = assessments.filter((a) => a.prodi === req.query.prodi);
    if (req.query.class) {
      assessments = assessments.filter(
        (a) =>
          a.targetClasses.includes("*") || a.targetClasses.includes(req.query.class)
      );
    }
    const data = [];
    for (const a of assessments) {
      data.push(await assessmentWithStats(a, now));
    }
    res.json({ success: true, data });
  })
);

router.post(
  "/",
  wrap(requireManager),
  wrap(async (req, res) => {
    const user = req.user;
    const payload = buildAssessmentPayload(req.body || {});
    if (!canManageClasses(user, payload.prodi, payload.targetClasses)) {
      throw httpError(403, "Anda tidak berwenang membuat asesmen untuk prodi/kelas tersebut.");
    }
    const now = new Date();
    const joinCode = generateJoinCode(await store.listJoinCodes());
    const assessment = await store.createAssessment({
      ...payload,
      id: store.newOnsiteId("onsite"),
      joinCode,
      createdBy: user.name || user.username,
      createdAt: now.toISOString(),
    });
    res.status(201).json({ success: true, data: assessment });
  })
);

router.get(
  "/:id",
  wrap(requireManager),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.params.id);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, assessment);
    res.json({ success: true, data: await assessmentWithStats(assessment, new Date()) });
  })
);

router.put(
  "/:id",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    const user = assertCanManage(req, current);
    if (current.status !== "DRAFT") {
      throw httpError(409, "Asesmen yang sudah live atau selesai tidak dapat diedit.");
    }
    const payload = buildAssessmentPayload(req.body || {});
    if (!canManageClasses(user, payload.prodi, payload.targetClasses)) {
      throw httpError(403, "Anda tidak berwenang memindahkan asesmen ke prodi/kelas tersebut.");
    }
    try {
      const updated = await store.updateAssessmentDraft(current.id, {
        ...payload,
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      if (err?.code === "LOCKED") throw httpError(409, err.message);
      if (err?.code === "NOT_FOUND") throw httpError(404, err.message);
      throw err;
    }
  })
);

router.put(
  "/:id/metadata",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, current);
    const parsed = validateAssessmentMetadataInput(req.body || {});
    if (!parsed.ok) throw httpError(400, parsed.message);

    const now = new Date();
    const update = {
      title: parsed.data.title,
      instructions: parsed.data.instructions,
    };
    if (
      current.mode === "takehome" &&
      current.status === "LIVE" &&
      parsed.data.deadlineAt !== undefined
    ) {
      if (new Date(parsed.data.deadlineAt).getTime() <= now.getTime()) {
        throw httpError(400, "Deadline take-home harus setelah waktu sekarang.");
      }
      update.deadlineAt = parsed.data.deadlineAt;
    }
    await store.updateAssessmentMetadata(current.id, update, now.toISOString());
    const updated = await store.getAssessmentById(current.id);
    res.json({ success: true, data: await assessmentWithStats(updated, now) });
  })
);

router.delete(
  "/:id",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, current);
    const result = await store.deleteAssessment(current.id);
    if (!result.deleted) {
      if (result.reason === "HAS_ATTEMPTS") {
        throw httpError(
          409,
          "Asesmen yang masih draft atau live dan sudah memiliki percobaan tidak dapat dihapus. Tutup asesmen terlebih dahulu untuk menghapusnya."
        );
      }
      throw httpError(404, "Asesmen tidak ditemukan.");
    }
    res.json({ success: true, message: "Asesmen berhasil dihapus." });
  })
);

router.post(
  "/:id/regenerate-code",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, current);
    if (current.status !== "DRAFT") {
      throw httpError(409, "Kode asesmen hanya dapat diacak ulang saat draft.");
    }
    const joinCode = generateJoinCode(await store.listJoinCodes());
    await store.updateJoinCode(current.id, joinCode, new Date().toISOString());
    res.json({ success: true, data: { joinCode } });
  })
);

router.post(
  "/:id/start",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    const user = assertCanManage(req, current);
    if (current.status !== "DRAFT") throw httpError(409, "Asesmen tidak berstatus draft.");
    if (!canManageClasses(user, current.prodi, current.targetClasses)) {
      throw httpError(403, "Anda tidak berwenang menjalankan asesmen ini.");
    }
    const validated = validateAssessmentInput(current);
    if (!validated.ok) throw httpError(400, validated.message);

    const now = nowWholeSecond();
    let endsAt;
    if (current.mode === "takehome") {
      if (!current.endsAt) {
        throw httpError(400, "Deadline asesmen take-home belum diatur.");
      }
      if (new Date(current.endsAt).getTime() <= now.getTime()) {
        throw httpError(400, "Deadline asesmen take-home sudah lewat.");
      }
      endsAt = current.endsAt;
    } else {
      endsAt = computeEndsAt(now, current.durationMinutes);
    }
    const started = await store.startAssessment(current.id, now.toISOString(), endsAt);
    if (!started) throw httpError(409, "Asesmen gagal dimulai.");
    const updated = await store.getAssessmentById(current.id);
    res.json({
      success: true,
      data: await assessmentWithStats(updated, new Date()),
    });
  })
);

router.post(
  "/:id/extend",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, current);
    if (current.status !== "LIVE") throw httpError(409, "Asesmen tidak sedang live.");
    const now = new Date();
    if (isAssessmentExpired(current, now)) {
      throw httpError(409, "Waktu asesmen sudah habis. Tutup asesmen untuk melanjutkan.");
    }
    const extra = Number(req.body?.extraMinutes);
    if (!Number.isInteger(extra) || extra < 1 || extra > 600) {
      throw httpError(400, "Tambahan waktu harus bilangan bulat 1 sampai 600 menit.");
    }
    const endsAt = extendEndsAt(current.endsAt, extra, now);
    await store.extendAssessment(current.id, endsAt, now.toISOString());
    const updated = await store.getAssessmentById(current.id);
    res.json({ success: true, data: await assessmentWithStats(updated, now) });
  })
);

router.post(
  "/:id/close",
  wrap(requireManager),
  wrap(async (req, res) => {
    const current = await store.getAssessmentById(req.params.id);
    if (!current) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, current);
    if (current.status !== "LIVE") throw httpError(409, "Asesmen tidak sedang live.");
    const now = new Date();
    await finalizeExpiredAttemptsForAssessment(current, now);
    const closed = await store.closeAssessment(current.id, now);
    if (!closed) throw httpError(409, "Asesmen gagal ditutup.");
    stopAssessmentTerminals(current.id);
    const updated = await store.getAssessmentById(current.id);
    res.json({ success: true, data: await assessmentWithStats(updated, now) });
  })
);

router.get(
  "/:id/attempts",
  wrap(requireManager),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.params.id);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, assessment);
    const now = new Date();
    await finalizeExpiredAttemptsForAssessment(assessment, now);
    const attempts = await store.listAttemptsByAssessment(assessment.id);
    res.json({
      success: true,
      data: attempts,
      serverNow: now.toISOString(),
    });
  })
);

router.post(
  "/:id/attempts/:attemptId/reset",
  wrap(requireManager),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.params.id);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    const actor = assertCanManage(req, assessment);
    const attempt = await store.getAttemptById(req.params.attemptId);
    if (!attempt || attempt.assessmentId !== assessment.id) {
      throw httpError(404, "Percobaan tidak ditemukan pada asesmen ini.");
    }
    const now = new Date();
    if (assessment.status !== "LIVE" || !isAssessmentActive(assessment, now)) {
      throw httpError(409, "Percobaan hanya dapat di-reset saat asesmen sedang live.");
    }
    const currentAttempt = await finalizeAttemptIfNeeded(assessment, attempt, now);
    if (currentAttempt.status !== "IN_PROGRESS") {
      throw httpError(409, "Percobaan yang sudah dikumpulkan tidak dapat di-reset.");
    }
    stopAttemptTerminals(attempt.id);
    await store.resetAttempt(attempt.id, assessment.questions, now);
    console.log(
      `[onsite] reset attempt ${attempt.id} (${attempt.studentNim}) oleh ${actor.username}`
    );
    const updated = await store.getAttemptById(attempt.id);
    res.json({
      success: true,
      data: updated,
      message: "Percobaan mahasiswa berhasil di-reset.",
    });
  })
);

router.get(
  "/:id/attempts/:attemptId",
  wrap(requireManager),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.params.id);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    assertCanManage(req, assessment);
    let attempt = await store.getAttemptById(req.params.attemptId);
    if (!attempt || attempt.assessmentId !== assessment.id) {
      throw httpError(404, "Percobaan tidak ditemukan pada asesmen ini.");
    }
    const now = new Date();
    attempt = await finalizeAttemptIfNeeded(assessment, attempt, now);
    if (attempt.status === "IN_PROGRESS") {
      throw httpError(409, "Mahasiswa masih mengerjakan asesmen ini.");
    }
    if (attempt.status === "SUBMITTED") {
      const currentAnswers = await store.listAnswersByAttempt(attempt.id);
      if (currentAnswers.some(needsAnswerAutoGrade)) {
        scheduleAttemptAutoGrade(attempt.id);
      }
    }
    res.json({
      success: true,
      data: await reviewDetail(assessment, attempt),
      serverNow: now.toISOString(),
    });
  })
);

router.put(
  "/:id/attempts/:attemptId/review",
  wrap(requireManager),
  wrap(async (req, res) => {
    const assessment = await store.getAssessmentById(req.params.id);
    if (!assessment) throw httpError(404, "Asesmen tidak ditemukan.");
    const actor = assertCanManage(req, assessment);
    let attempt = await store.getAttemptById(req.params.attemptId);
    if (!attempt || attempt.assessmentId !== assessment.id) {
      throw httpError(404, "Percobaan tidak ditemukan pada asesmen ini.");
    }
    const now = new Date();
    attempt = await finalizeAttemptIfNeeded(assessment, attempt, now);
    if (attempt.status === "IN_PROGRESS") {
      throw httpError(409, "Mahasiswa masih mengerjakan asesmen ini.");
    }

    const validate = req.body?.validate === true;
    if (attempt.status === "VALIDATED" && !validate) {
      throw httpError(409, "Percobaan sudah tervalidasi; simpan ulang dengan validasi.");
    }

    const existing = await store.listAnswersByAttempt(attempt.id);
    const merged = new Map(
      existing.map((a) => [
        a.id,
        {
          id: a.id,
          questionId: a.questionId,
          codeScore: a.codeScore,
          explanationScore: a.explanationScore,
          feedback: a.feedback || "",
        },
      ])
    );

    const incoming = Array.isArray(req.body?.answers) ? req.body.answers : [];
    for (const item of incoming) {
      const current = merged.get(item?.id);
      if (!current) throw httpError(400, "Data jawaban tidak cocok dengan percobaan ini.");
      if (item.codeScore !== undefined) {
        current.codeScore = parseScoreInput(item.codeScore, "Skor kode");
      }
      if (item.explanationScore !== undefined) {
        current.explanationScore = parseScoreInput(item.explanationScore, "Skor penjelasan");
      }
      if (item.feedback !== undefined) {
        current.feedback = String(item.feedback || "").slice(0, 5000);
      }
    }

    const mergedList = [...merged.values()];
    let finalScore = null;
    if (validate) {
      const check = validateReviewScores(assessment.questions, mergedList);
      if (!check.ok) throw httpError(400, check.message);
      const byQuestion = new Map();
      for (const item of mergedList) {
        byQuestion.set(item.questionId, {
          codeScore: item.codeScore,
          explanationScore: item.explanationScore,
        });
      }
      finalScore = computeFinalScore(assessment.questions, byQuestion);
      if (finalScore === null) {
        throw httpError(400, "Skor semua soal belum lengkap untuk validasi.");
      }
    }

    await store.saveReview(attempt.id, mergedList, {
      validate,
      finalScore,
      validatedBy: actor.name || actor.username,
      now: now.toISOString(),
      actor,
    });

    const updated = await store.getAttemptById(attempt.id);
    if (validate) await notifyOnsiteGraded(assessment, attempt, updated);
    res.json({
      success: true,
      data: await reviewDetail(assessment, updated),
      message: validate ? "Nilai percobaan berhasil divalidasi." : "Draf skor berhasil disimpan.",
    });
  })
);

export default router;
