import { WebSocket, WebSocketServer } from "ws";
import * as store from "./onsiteStore.js";
import { scheduleAttemptAutoGrade } from "./onsiteGrader.js";
import { startInteractiveGoProgram } from "./onsiteRunner.js";
import { verifyAttemptToken } from "./attemptTokens.js";
import { attemptRunRate } from "./runnerLimits.js";
import {
  attemptEndsAt,
  effectiveSubmittedAt,
  isAttemptActive,
  MAX_CODE_LENGTH,
  MAX_RUN_STDIN_LENGTH,
  SUPPORTED_CODE_LANGUAGES,
} from "./onsiteLogic.js";

const TERMINAL_PATH = "/api/onsite/terminal";
// Satu pesan memuat kode (<= MAX_CODE_LENGTH karakter, hingga 4 byte tiap karakter) plus amplop JSON.
const MAX_MESSAGE_BYTES = MAX_CODE_LENGTH * 4 + 4096;
const activeSessions = new Map();

function validationError(message) {
  const err = new Error(message);
  err.expose = true;
  return err;
}

async function resolveRunStart(msg) {
  const attemptId = String(msg.attemptId || "").trim();
  if (!(await verifyAttemptToken(attemptId, msg.attemptToken))) {
    throw validationError("Sesi Percobaan tidak valid. Masuk ulang dengan Kode Asesmen, NIM, dan PIN.");
  }
  const wait = attemptRunRate.hit(attemptId);
  if (wait > 0) throw validationError("Terlalu banyak permintaan jalankan kode. Tunggu sebentar.");
  const attempt = await store.getAttemptById(attemptId);
  if (!attempt) throw validationError("Percobaan tidak ditemukan.");
  const assessment = await store.getAssessmentById(attempt.assessmentId);
  if (!assessment) throw validationError("Asesmen tidak ditemukan.");
  if (attempt.status !== "IN_PROGRESS") {
    throw validationError("Jawaban sudah dikumpulkan dan tidak dapat dijalankan lagi.");
  }
  const now = new Date();
  if (!isAttemptActive(assessment, attempt, now)) {
    const submitted = await store.submitAttempt(
      attempt.id,
      effectiveSubmittedAt(assessment, now, attempt)
    );
    if (submitted) scheduleAttemptAutoGrade(attempt.id);
    throw validationError("Waktu asesmen telah habis. Jawaban terakhir telah dikumpulkan.");
  }
  const questionId = String(msg.questionId || "");
  const question = assessment.questions.find((q) => q.id === questionId);
  if (!question) throw validationError("Soal tidak ditemukan pada asesmen ini.");
  if (!SUPPORTED_CODE_LANGUAGES.has(String(question.language || "").toLowerCase())) {
    throw validationError("Runner hanya tersedia untuk soal berbahasa Go.");
  }
  const code = typeof msg.code === "string" ? msg.code : "";
  if (!code.trim()) throw validationError("Tulis kode terlebih dahulu.");
  if (code.length > MAX_CODE_LENGTH) throw validationError("Kode jawaban terlalu panjang.");

  const endsAt = attemptEndsAt(assessment, attempt) || assessment.endsAt;
  const deadlineMs = endsAt ? new Date(endsAt).getTime() : 0;
  return {
    attemptId: attempt.id,
    assessmentId: assessment.id,
    questionId,
    code,
    deadlineMs: Number.isFinite(deadlineMs) ? deadlineMs : 0,
  };
}

function send(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // koneksi mungkin sedang ditutup
  }
}

export function stopAttemptTerminals(attemptId) {
  const entry = activeSessions.get(String(attemptId || ""));
  if (!entry) return;
  entry.session.stop();
}

export function stopAssessmentTerminals(assessmentId) {
  const target = String(assessmentId || "");
  for (const entry of activeSessions.values()) {
    if (entry.assessmentId === target) entry.session.stop();
  }
}

function handleConnection(ws) {
  let started = false;
  let entry = null;
  let deadlineTimer = null;

  const clearDeadline = () => {
    if (deadlineTimer) {
      clearTimeout(deadlineTimer);
      deadlineTimer = null;
    }
  };
  const detachEntry = () => {
    if (entry && activeSessions.get(entry.attemptId) === entry) {
      activeSessions.delete(entry.attemptId);
    }
    entry = null;
  };
  const cleanup = () => {
    clearDeadline();
    if (entry) entry.session.stop();
    detachEntry();
  };

  ws.on("close", cleanup);
  ws.on("error", cleanup);

  ws.on("message", async (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      send(ws, { type: "error", message: "Pesan terminal tidak valid." });
      return;
    }
    if (!msg || typeof msg !== "object") {
      send(ws, { type: "error", message: "Pesan terminal tidak valid." });
      return;
    }

    if (msg.type === "start") {
      if (started) {
        send(ws, { type: "error", message: "Sesi terminal sudah dimulai." });
        return;
      }
      started = true;
      try {
        const info = await resolveRunStart(msg);
        if (ws.readyState !== WebSocket.OPEN) {
          started = false;
          return;
        }
        if (activeSessions.has(info.attemptId)) {
          throw validationError("Sesi terminal untuk percobaan ini masih aktif. Hentikan dulu.");
        }

        const sessionEntry = {
          attemptId: info.attemptId,
          assessmentId: info.assessmentId,
          session: null,
        };
        const session = startInteractiveGoProgram({
          code: info.code,
          onEvent: (event) => {
            send(ws, event);
            if (event.type === "exit" || event.type === "error") {
              clearDeadline();
              if (entry === sessionEntry) detachEntry();
            }
          },
        });
        sessionEntry.session = session;
        entry = sessionEntry;
        activeSessions.set(info.attemptId, sessionEntry);

        if (info.deadlineMs > 0) {
          const delay = Math.max(0, info.deadlineMs - Date.now());
          deadlineTimer = setTimeout(() => {
            send(ws, { type: "error", message: "Waktu asesmen telah habis. Terminal dihentikan." });
            session.stop();
          }, Math.min(delay, 2_147_483_647));
        }
      } catch (err) {
        started = false;
        detachEntry();
        if (!err?.expose) console.warn("[onsite] terminal start error:", err);
        send(ws, {
          type: "error",
          message: err?.expose && err instanceof Error ? err.message : "Gagal memulai terminal.",
        });
      }
      return;
    }

    if (msg.type === "stdin") {
      if (!entry) {
        send(ws, { type: "error", message: "Sesi terminal belum dimulai." });
        return;
      }
      const data = typeof msg.data === "string" ? msg.data : "";
      if (!data) return;
      if (data.length > MAX_RUN_STDIN_LENGTH) {
        send(ws, { type: "error", message: "Input terminal terlalu panjang." });
        return;
      }
      const line = data.endsWith("\n") ? data : `${data}\n`;
      if (!entry.session.write(line)) {
        send(ws, { type: "error", message: "Input terminal gagal dikirim." });
      }
      return;
    }

    if (msg.type === "stop") {
      if (entry) entry.session.stop();
      return;
    }

    if (msg.type === "ping") {
      send(ws, { type: "pong" });
      return;
    }

    send(ws, { type: "error", message: "Perintah terminal tidak dikenal." });
  });
}

/**
 * Browser selalu mengirim Origin pada WebSocket dan skrip halaman lain tidak dapat memalsukannya.
 * Diizinkan: origin yang sama dengan Host, atau yang terdaftar di PORTAL_ORIGIN / CORS_ORIGINS.
 */
export function isAllowedTerminalOrigin(req, env = process.env) {
  const origin = req.headers.origin;
  if (!origin) return false;
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  if (host === req.headers.host) return true;
  const allowed = [env.PORTAL_ORIGIN, ...String(env.CORS_ORIGINS || "").split(",")]
    .map((o) => String(o || "").trim().replace(/\/$/, ""))
    .filter(Boolean);
  return allowed.includes(origin);
}

export function attachOnsiteTerminal(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  server.on("upgrade", (req, socket, head) => {
    let pathname = "";
    try {
      pathname = new URL(req.url, "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== TERMINAL_PATH) {
      socket.destroy();
      return;
    }
    if (!isAllowedTerminalOrigin(req)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });
  wss.on("connection", handleConnection);
  wss.on("error", (err) => {
    console.warn("[onsite] terminal websocket error:", err.message);
  });
  return wss;
}
