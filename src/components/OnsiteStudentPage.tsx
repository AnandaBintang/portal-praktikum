import { useEffect, useRef, useState, type FormEvent } from "react";
import Editor from "@monaco-editor/react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Clock,
  CornersOut,
  LockKey,
  Play,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import "../monacoSetup";
import {
  formatCountdown,
  formatOnsiteDateTime,
  ONSITE_LANGUAGES,
  type OnsiteMode,
  type StudentOnsiteLivePayload,
  type StudentOnsiteQuestion,
  type StudentOnsiteSubmittedPayload,
} from "../types/onsite";
import { OnsitePrompt } from "./OnsitePrompt";
import { StudentSearchSelect } from "./StudentSearchSelect";

interface RosterStudent {
  nim: string;
  name: string;
  class: string;
}

interface LookupData {
  assessment: {
    title: string;
    instructions: string;
    prodi: string;
    mode?: OnsiteMode;
    targetClasses: string[];
    classes: string[];
    durationMinutes: number;
    startedAt: string;
    endsAt: string;
    serverNow: string;
  };
  students: RosterStudent[];
}

interface AnswerState {
  code: string;
  explanation: string;
  codeTouched?: boolean;
}

interface SubmittedInfo {
  title: string;
  submittedAt: string | null;
  status: string;
}

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  memoryExceeded: boolean;
  durationMs: number;
}

function runResultLabel(result: RunResult): string {
  if (result.timedOut) return "Timeout";
  if (result.memoryExceeded) return "Memori terlampaui";
  if (result.outputLimitExceeded) return "Output terlalu panjang";
  if (result.exitCode === 0) return "Selesai";
  return `Error (exit ${result.exitCode ?? "-"})`;
}

const SESSION_KEY = "onsite_attempt_session";

function languageLabel(id: string) {
  return ONSITE_LANGUAGES.find((l) => l.id === id)?.label || id;
}

function fileExtensionFor(language: string) {
  const map: Record<string, string> = {
    go: "go",
    javascript: "js",
    typescript: "ts",
    python: "py",
    sql: "sql",
    java: "java",
    cpp: "cpp",
    html: "html",
    css: "css",
  };
  return map[language] || "txt";
}

interface InsertionBurstState {
  windowStart: number;
  chars: number;
  lastPasteAt: number;
  lastReportAt: number;
}

const INTEGRITY_SNIPPET_LIMIT = 300;

function integritySnippet(text: string): string {
  return String(text || "").replace(/\r\n?/g, "\n").slice(0, INTEGRITY_SNIPPET_LIMIT);
}

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, Math.max(0, index)).split("\n").length;
}

function describeTextInsertion(before: string, after: string) {
  const a = String(before || "");
  const b = String(after || "");
  if (a === b) return { addedChars: 0 };
  let start = 0;
  const maxStart = Math.min(a.length, b.length);
  while (start < maxStart && a[start] === b[start]) start += 1;
  let endBefore = a.length - 1;
  let endAfter = b.length - 1;
  while (endBefore >= start && endAfter >= start && a[endBefore] === b[endAfter]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const addedChars = Math.max(0, endAfter - start + 1);
  if (addedChars === 0) return { addedChars: 0 };
  const inserted = b.slice(start, endAfter + 1);
  const lineStart = b.slice(0, start).split("\n").length;
  return {
    addedChars,
    lineStart,
    lineEnd: lineStart + (inserted.match(/\n/g) || []).length,
    snippet: integritySnippet(inserted),
  };
}

export default function OnsiteStudentPage() {
  const [stage, setStage] = useState<"join" | "live" | "submitted">("join");
  const [codeInput, setCodeInput] = useState("");
  const [lookup, setLookup] = useState<LookupData | null>(null);
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedNim, setSelectedNim] = useState("");
  const [error, setError] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  const [attemptId, setAttemptId] = useState("");
  const [assessmentTitle, setAssessmentTitle] = useState("");
  const [assessmentInstructions, setAssessmentInstructions] = useState("");
  const [endsAtIso, setEndsAtIso] = useState("");
  const [serverOffset, setServerOffset] = useState(0);
  const [questions, setQuestions] = useState<StudentOnsiteQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [integrityWarning, setIntegrityWarning] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<SubmittedInfo | null>(null);
  const [runInputs, setRunInputs] = useState<Record<string, string>>({});
  const [runResults, setRunResults] = useState<Record<string, RunResult>>({});
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});
  const [runningQuestionId, setRunningQuestionId] = useState("");

  const answersRef = useRef<Record<string, AnswerState>>({});
  const questionsRef = useRef<StudentOnsiteQuestion[]>([]);
  const activeIndexRef = useRef(0);
  const attemptIdRef = useRef("");
  const endsAtRef = useRef("");
  const stageRef = useRef(stage);
  const submittedRef = useRef(false);
  const submittingRef = useRef(false);
  const autoSubmitRef = useRef(false);
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const didAutoResumeRef = useRef(false);
  const finishRef = useRef<(flushActive: boolean) => Promise<void>>(async () => {});
  const burstRef = useRef<Record<string, InsertionBurstState>>({});

  const reportIntegrityEvent = (
    payload: Record<string, unknown>,
    warning?: string
  ) => {
    const id = attemptIdRef.current;
    if (!id || submittedRef.current) return;
    fetch(`/api/onsite/attempts/${id}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
    if (warning) setIntegrityWarning(warning);
  };

  const markPaste = (
    field: "code" | "explanation",
    questionId: string,
    chars: number,
    detail: { lineStart?: number; lineEnd?: number; snippet?: string } = {}
  ) => {
    if (!questionId || chars <= 0 || submittedRef.current) return;
    const key = `${questionId}:${field}`;
    const now = Date.now();
    burstRef.current[key] = {
      windowStart: now,
      chars: 0,
      lastPasteAt: now,
      lastReportAt: now,
    };
    reportIntegrityEvent(
      { type: `${field}_paste`, chars, questionId, ...detail },
      `Sistem mencatat aktivitas paste pada ${field === "code" ? "kode" : "penjelasan"}. Aktivitas ini akan ditinjau pengelola.`
    );
  };

  const registerInsertion = (
    field: "code" | "explanation",
    questionId: string,
    addedChars: number,
    detail: { lineStart?: number; lineEnd?: number; snippet?: string } = {}
  ) => {
    if (!questionId || addedChars <= 0 || submittedRef.current) return;
    const key = `${questionId}:${field}`;
    const now = Date.now();
    const tracker =
      burstRef.current[key] ||
      (burstRef.current[key] = {
        windowStart: now,
        chars: 0,
        lastPasteAt: 0,
        lastReportAt: 0,
      });
    if (now - tracker.lastPasteAt < 500) return;
    if (now - tracker.windowStart > 1000) {
      tracker.windowStart = now;
      tracker.chars = 0;
    }
    tracker.chars += addedChars;
    if (now - tracker.lastReportAt < 2000) return;
    if (addedChars >= 80 || tracker.chars >= 120) {
      const windowMs = Math.max(1, now - tracker.windowStart);
      const burstChars = Math.max(addedChars, tracker.chars);
      tracker.lastReportAt = now;
      tracker.windowStart = now;
      tracker.chars = 0;
      reportIntegrityEvent(
        { type: `${field}_rapid_insert`, addedChars: burstChars, windowMs, questionId, ...detail },
        `Sistem mencatat lonjakan input teks pada ${field === "code" ? "kode" : "penjelasan"}. Aktivitas ini akan ditinjau pengelola.`
      );
    }
  };

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    attemptIdRef.current = attemptId;
  }, [attemptId]);

  useEffect(() => {
    endsAtRef.current = endsAtIso;
  }, [endsAtIso]);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  const applyLivePayload = (data: StudentOnsiteLivePayload) => {
    const initialAnswers: Record<string, AnswerState> = {};
    for (const q of data.questions) {
      initialAnswers[q.id] = { code: "", explanation: "" };
    }
    for (const a of data.answers) {
      initialAnswers[a.questionId] = {
        code: a.code || "",
        explanation: a.explanation || "",
        codeTouched: Boolean(a.code),
      };
    }
    const offset = new Date(data.serverNow).getTime() - Date.now();
    setAttemptId(data.attempt.id);
    attemptIdRef.current = data.attempt.id;
    setAssessmentTitle(data.assessment.title);
    setAssessmentInstructions(data.assessment.instructions || "");
    setEndsAtIso(data.assessment.endsAt);
    endsAtRef.current = data.assessment.endsAt;
    setServerOffset(offset);
    setQuestions(data.questions);
    questionsRef.current = data.questions;
    setAnswers(initialAnswers);
    answersRef.current = initialAnswers;
    setActiveIndex(0);
    activeIndexRef.current = 0;
    setSavedAt(data.attempt.lastSavedAt);
    setSaveState(data.attempt.lastSavedAt ? "saved" : "idle");
    setRemaining(
      Math.max(
        0,
        Math.floor((new Date(data.assessment.endsAt).getTime() - (Date.now() + offset)) / 1000)
      )
    );
    setSubmitError("");
    setIntegrityWarning("");
    setError("");
    setRunInputs({});
    setRunResults({});
    setRunErrors({});
    setRunningQuestionId("");
    submittedRef.current = false;
    submittingRef.current = false;
    autoSubmitRef.current = false;
    burstRef.current = {};
    setStage("live");
  };

  const applySubmittedPayload = (data: StudentOnsiteSubmittedPayload) => {
    submittedRef.current = true;
    setSubmittedInfo({
      title: data.assessment.title,
      submittedAt: data.attempt.submittedAt,
      status: data.attempt.status,
    });
    for (const timer of saveTimersRef.current.values()) window.clearTimeout(timer);
    saveTimersRef.current.clear();
    setStage("submitted");
  };

  const joinByCodeAndNim = async (code: string, nim: string, isAutoResume = false) => {
    setIsJoining(true);
    setError("");
    try {
      const res = await fetch("/api/onsite/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, nim }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal bergabung ke asesmen.");
      }
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, nim }));
      if (payload.data.submitted) {
        applySubmittedPayload(payload.data as StudentOnsiteSubmittedPayload);
      } else {
        applyLivePayload(payload.data as StudentOnsiteLivePayload);
      }
    } catch (err) {
      if (isAutoResume) sessionStorage.removeItem(SESSION_KEY);
      setError(err instanceof Error ? err.message : "Gagal bergabung ke asesmen.");
    } finally {
      setIsJoining(false);
    }
  };

  useEffect(() => {
    if (didAutoResumeRef.current) return;
    didAutoResumeRef.current = true;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved.code === "string" && typeof saved.nim === "string") {
        setCodeInput(saved.code);
        void joinByCodeAndNim(saved.code, saved.nim, true);
      }
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveQuestion = async (questionId: string) => {
    if (stageRef.current !== "live" || submittedRef.current) return false;
    const id = attemptIdRef.current;
    if (!id) return false;
    const current = answersRef.current[questionId];
    if (!current) return false;
    const pending = saveTimersRef.current.get(questionId);
    if (pending) {
      window.clearTimeout(pending);
      saveTimersRef.current.delete(questionId);
    }
    setSaveState("saving");
    try {
      const res = await fetch(`/api/onsite/attempts/${id}/answers/${questionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: current.code,
          explanation: current.explanation,
        }),
      });
      const payload = await res.json();
      if (res.status === 409) {
        setRemaining(0);
        void finishRef.current(false);
        return false;
      }
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal menyimpan jawaban.");
      }
      setSavedAt(payload.data?.savedAt || new Date().toISOString());
      setSaveState("saved");
      if (payload.data?.serverNow) {
        const newOffset = new Date(payload.data.serverNow).getTime() - Date.now();
        setServerOffset(newOffset);
        const nowServer = Date.now() + newOffset;
        const rem = Math.floor((new Date(endsAtRef.current).getTime() - nowServer) / 1000);
        if (rem <= 0) setRemaining(0);
      }
      return true;
    } catch {
      setSaveState("error");
      return false;
    }
  };

  const queueSave = (questionId: string) => {
    const existing = saveTimersRef.current.get(questionId);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      saveTimersRef.current.delete(questionId);
      void saveQuestion(questionId);
    }, 3000);
    saveTimersRef.current.set(questionId, timer);
  };

  const updateAnswer = (questionId: string, patch: Partial<AnswerState>) => {
    const current = answersRef.current[questionId] || { code: "", explanation: "" };
    const nextAnswer: AnswerState = {
      ...current,
      ...patch,
      codeTouched: patch.code !== undefined ? true : current.codeTouched,
    };
    const nextAnswers = { ...answersRef.current, [questionId]: nextAnswer };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setSaveState("idle");
    queueSave(questionId);
  };

  const finishSubmission = async (flushActive: boolean) => {
    if (submittedRef.current || submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError("");
    try {
      if (flushActive) {
        const activeQuestion = questionsRef.current[activeIndexRef.current];
        if (activeQuestion) {
          await saveQuestion(activeQuestion.id);
        }
      }
      const id = attemptIdRef.current;
      const res = await fetch(`/api/onsite/attempts/${id}/submit`, { method: "POST" });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal mengumpulkan jawaban.");
      }
      submittedRef.current = true;
      for (const timer of saveTimersRef.current.values()) window.clearTimeout(timer);
      saveTimersRef.current.clear();
      setSubmittedInfo({
        title: assessmentTitle,
        submittedAt: payload.data?.submittedAt || new Date().toISOString(),
        status: payload.data?.status || "SUBMITTED",
      });
      setStage("submitted");
    } catch (err) {
      autoSubmitRef.current = false;
      setSubmitError(err instanceof Error ? err.message : "Gagal mengumpulkan jawaban.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  finishRef.current = finishSubmission;

  useEffect(() => {
    if (stage !== "live" || !endsAtIso) return;
    const tick = () => {
      const nowServer = Date.now() + serverOffset;
      const rem = Math.max(
        0,
        Math.floor((new Date(endsAtIso).getTime() - nowServer) / 1000)
      );
      setRemaining(rem);
      if (rem <= 0 && !autoSubmitRef.current && !submittedRef.current) {
        autoSubmitRef.current = true;
        void finishRef.current(true);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [stage, endsAtIso, serverOffset]);

  useEffect(() => {
    if (stage !== "live" || !attemptId) return;
    const postEvent = (type: "tab_hidden" | "fullscreen_exit") => {
      fetch(`/api/onsite/attempts/${attemptId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      }).catch(() => {});
      setIntegrityWarning(
        type === "tab_hidden"
          ? "Sistem mencatat Anda berpindah tab. Tetap fokus pada asesmen."
          : "Sistem mencatat Anda keluar dari mode layar penuh."
      );
    };
    const handleVisibility = () => {
      if (document.hidden) postEvent("tab_hidden");
    };
    let wasFullscreen = Boolean(document.fullscreenElement);
    const handleFullscreen = () => {
      const nowFullscreen = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFullscreen);
      if (wasFullscreen && !nowFullscreen) postEvent("fullscreen_exit");
      wasFullscreen = nowFullscreen;
    };
    setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("fullscreenchange", handleFullscreen);
    };
  }, [stage, attemptId]);

  useEffect(() => {
    if (stage !== "live") return;
    const flushOnUnload = () => {
      if (submittedRef.current) return;
      const id = attemptIdRef.current;
      const q = questionsRef.current[activeIndexRef.current];
      const answer = q ? answersRef.current[q.id] : null;
      if (!id || !q || !answer) return;
      // ponytail: flush best-effort saat tab ditutup; autosave 3 detik tetap jalur utama.
      void fetch(`/api/onsite/attempts/${id}/answers/${q.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answer),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("beforeunload", flushOnUnload);
    return () => window.removeEventListener("beforeunload", flushOnUnload);
  }, [stage]);

  useEffect(() => {
    return () => {
      for (const timer of saveTimersRef.current.values()) window.clearTimeout(timer);
      saveTimersRef.current.clear();
    };
  }, []);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const code = codeInput.trim();
    if (!code) {
      setError("Masukkan kode asesmen terlebih dahulu.");
      return;
    }
    setIsLookingUp(true);
    setError("");
    setLookup(null);
    setSelectedClass("");
    setSelectedNim("");
    try {
      const res = await fetch(`/api/onsite/code/${encodeURIComponent(code)}`);
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Kode asesmen tidak ditemukan.");
      }
      const data = payload.data as LookupData;
      setLookup(data);
      if (data.assessment.classes.length === 1) {
        setSelectedClass(data.assessment.classes[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memeriksa kode asesmen.");
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!lookup) return;
    if (!selectedClass) {
      setError("Pilih kelas praktikum Anda terlebih dahulu.");
      return;
    }
    if (!selectedNim) {
      setError("Pilih NIM Anda terlebih dahulu.");
      return;
    }
    await joinByCodeAndNim(codeInput.trim(), selectedNim);
  };

  const switchQuestion = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= questions.length) return;
    const current = questions[activeIndex];
    if (current) void saveQuestion(current.id);
    setActiveIndex(nextIndex);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser menolak fullscreen; bukan blocker */
    }
  };

  const handleSubmitClick = () => {
    if (
      window.confirm(
        "Kumpulkan jawaban sekarang? Setelah dikumpulkan, jawaban tidak dapat diubah lagi."
      )
    ) {
      void finishSubmission(true);
    }
  };

  const resetToJoin = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setStage("join");
    setLookup(null);
    setSelectedClass("");
    setSelectedNim("");
    setCodeInput("");
    setSubmittedInfo(null);
    setError("");
  };

  const currentQuestion = questions[activeIndex];
  const currentAnswer = currentQuestion
    ? answers[currentQuestion.id] || { code: "", explanation: "" }
    : { code: "", explanation: "" };
  const currentCode =
    currentQuestion && currentAnswer.codeTouched
      ? currentAnswer.code
      : currentAnswer.code || currentQuestion?.starterCode || "";
  const currentRunResult = currentQuestion ? runResults[currentQuestion.id] : null;
  const currentRunError = currentQuestion ? runErrors[currentQuestion.id] || "" : "";
  const isCurrentGo = currentQuestion?.language?.toLowerCase() === "go";
  const isCurrentRunning = Boolean(
    currentQuestion && runningQuestionId === currentQuestion.id
  );

  const handleRunClick = async () => {
    if (!currentQuestion || !isCurrentGo || runningQuestionId || submittedRef.current) return;
    const questionId = currentQuestion.id;
    if (!currentCode.trim()) {
      setRunErrors((prev) => ({ ...prev, [questionId]: "Kode masih kosong." }));
      return;
    }
    setRunningQuestionId(questionId);
    setRunErrors((prev) => ({ ...prev, [questionId]: "" }));
    try {
      const id = attemptIdRef.current;
      const res = await fetch(`/api/onsite/attempts/${id}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId,
          code: currentCode,
          stdin: runInputs[questionId] || "",
        }),
      });
      const rawBody = await res.text();
      let payload: { success?: boolean; message?: string; data?: RunResult } | null = null;
      try {
        payload = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        payload = null;
      }
      if (!payload) {
        const looksLikeHtml = rawBody.trimStart().startsWith("<");
        throw new Error(
          res.status === 404 || looksLikeHtml
            ? "Endpoint runner tidak ditemukan. Restart server agar kode terbaru aktif."
            : `Respons server tidak valid (HTTP ${res.status}).`
        );
      }
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal menjalankan kode.");
      }
      setRunResults((prev) => ({ ...prev, [questionId]: payload.data as RunResult }));
    } catch (err) {
      setRunErrors((prev) => ({
        ...prev,
        [questionId]:
          err instanceof Error ? err.message : "Gagal menjalankan kode.",
      }));
    } finally {
      setRunningQuestionId("");
    }
  };
  const classStudents = lookup
    ? lookup.students.filter((s) => s.class === selectedClass)
    : [];
  const timerDanger = remaining <= 300;
  const answeredCount = questions.filter((q) => {
    const a = answers[q.id];
    return Boolean(a && (a.code.trim() || a.explanation.trim()));
  }).length;

  if (stage === "join") {
    return (
      <div className="min-h-screen bg-[#f1f5f9] text-slate-900 font-sans">
        <nav className="border-b border-slate-200 bg-white px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <a
            href="/"
            className="flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-[#8a0b26]"
          >
            <ArrowLeft size={15} weight="bold" />
            Kembali ke Portal
          </a>
          <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-[#fdf2f4] text-[#8a0b26] border border-[#fecdd3]">
            ASESMEN ONSITE
          </span>
        </nav>

        <main className="max-w-xl mx-auto px-4 py-10 space-y-4">
          <div className="bg-white border border-slate-200 border-t-[10px] border-t-[#8a0b26] rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
            <div className="space-y-2">
              <h1 className="font-display font-extrabold text-2xl text-slate-900">
                Masuk Asesmen Onsite
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Masukkan kode asesmen dari asisten praktikum, lalu pilih kelas dan NIM Anda.
              </p>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                <WarningCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleLookup} className="space-y-3">
              <label className="block text-xs font-bold text-slate-900">
                Kode Asesmen <span className="text-[#8a0b26]">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Contoh: A7K2M9"
                  maxLength={12}
                  autoFocus
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-4 py-3 font-mono font-bold tracking-[0.2em] text-base uppercase outline-none focus:border-[#8a0b26] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={isLookingUp || isJoining}
                  className="px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  {isLookingUp ? "Memeriksa..." : "Cek Kode"}
                </button>
              </div>
            </form>

            {lookup && (
              <form onSubmit={handleJoin} className="space-y-4 pt-4 border-t border-slate-100">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="text-[10px] font-mono font-bold text-[#8a0b26] uppercase">
                    Asesmen ditemukan
                  </p>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {lookup.assessment.title}
                  </h2>
                  {lookup.assessment.instructions && (
                    <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                      {lookup.assessment.instructions}
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-slate-500 pt-1">
                    {lookup.assessment.mode === "takehome"
                      ? `Take-home · Durasi ${lookup.assessment.durationMinutes} menit · Deadline ${formatOnsiteDateTime(lookup.assessment.endsAt)}`
                      : `Durasi ${lookup.assessment.durationMinutes} menit`}
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-900">
                    Kelas Praktikum <span className="text-[#8a0b26]">*</span>
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {lookup.assessment.classes.map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => {
                          setSelectedClass(cls);
                          setSelectedNim("");
                        }}
                        className={`px-4 py-2.5 rounded-xl border text-xs font-mono font-bold cursor-pointer transition-colors ${
                          selectedClass === cls
                            ? "bg-[#fdf2f4] border-[#8a0b26] text-[#8a0b26]"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="onsite-student-picker"
                    className="block text-xs font-bold text-slate-900"
                  >
                    NIM & Nama Mahasiswa <span className="text-[#8a0b26]">*</span>
                  </label>
                  <StudentSearchSelect
                    key={selectedClass}
                    students={classStudents}
                    value={selectedNim}
                    onChange={setSelectedNim}
                    disabled={!selectedClass}
                    inputId="onsite-student-picker"
                  />
                  <p className="text-[11px] text-slate-500">
                    Cari berdasarkan NIM atau nama. Pastikan NIM dan nama yang dipilih benar. Satu
                    NIM hanya punya satu percobaan.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isJoining || !selectedClass || !selectedNim}
                  className="w-full py-3 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-sm font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2"
                >
                  <LockKey size={17} weight="bold" />
                  <span>{isJoining ? "Memulai..." : "Mulai / Lanjutkan Asesmen"}</span>
                </button>
              </form>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-400 font-mono">
            Waktu berjalan di server. Jangan menutup halaman saat mengerjakan.
          </p>
        </main>
      </div>
    );
  }

  if (stage === "submitted") {
    return (
      <div className="min-h-screen bg-[#f1f5f9] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-7 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle size={32} weight="fill" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display font-extrabold text-xl text-slate-900">
              Jawaban Sudah Dikumpulkan
            </h1>
            <p className="text-xs text-slate-600">
              {submittedInfo?.title || assessmentTitle}
            </p>
            <p className="text-[11px] font-mono text-slate-500">
              Waktu kumpul: {formatOnsiteDateTime(submittedInfo?.submittedAt || null)} WIB
            </p>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Jawaban tidak dapat diubah lagi. Nilai akan direview oleh asisten/dosen.
          </p>
          <button
            onClick={resetToJoin}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-slate-900 font-sans flex flex-col">
      <div className="lg:hidden bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] text-amber-800 flex items-start gap-2">
        <WarningCircle size={15} weight="fill" className="shrink-0 mt-0.5" />
        <span>Layar sempit terdeteksi. Editor livecode nyaman dipakai di layar minimal 1024px.</span>
      </div>

      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="min-w-0">
          <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">
            Asesmen Onsite
          </p>
          <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
            {assessmentTitle}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar layar penuh" : "Mode layar penuh"}
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <CornersOut size={15} weight="bold" />
            <span className="hidden md:inline">{isFullscreen ? "Keluar Fullscreen" : "Layar Penuh"}</span>
          </button>

          <div
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border font-mono font-extrabold text-sm sm:text-base ${
              timerDanger
                ? "bg-rose-50 border-rose-300 text-rose-700"
                : "bg-slate-900 border-slate-900 text-white"
            }`}
          >
            <Clock size={17} weight="bold" />
            <span>{formatCountdown(remaining)}</span>
          </div>
        </div>
      </header>

      {integrityWarning && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-4 z-50 max-w-sm bg-amber-50 border border-amber-300 shadow-lg rounded-xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2"
        >
          <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
          <span className="flex-1">{integrityWarning}</span>
          <button
            type="button"
            onClick={() => setIntegrityWarning("")}
            className="p-1 rounded-lg hover:bg-amber-100 text-amber-700 cursor-pointer"
            aria-label="Tutup peringatan"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {submitError && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 sm:px-6 py-2.5 text-xs text-rose-700 flex items-center justify-between gap-3">
          <span>{submitError}</span>
          <button
            type="button"
            onClick={() => void finishSubmission(true)}
            disabled={isSubmitting}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
          >
            Coba Kumpulkan Lagi
          </button>
        </div>
      )}

      <div className="flex-1 max-w-[1500px] w-full mx-auto px-3 sm:px-5 py-4 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4">
        <aside className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 h-fit lg:sticky lg:top-[84px]">
          <div>
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-2">
              Daftar Soal
            </p>
            <div className="grid grid-cols-5 lg:grid-cols-4 gap-2">
              {questions.map((q, idx) => {
                const a = answers[q.id];
                const answered = Boolean(a && (a.code.trim() || a.explanation.trim()));
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => switchQuestion(idx)}
                    className={`h-9 rounded-lg border font-mono text-xs font-bold cursor-pointer transition-colors ${
                      isActive
                        ? "bg-[#8a0b26] border-[#8a0b26] text-white"
                        : answered
                        ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                    title={answered ? "Sudah diisi" : "Belum diisi"}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] font-mono text-slate-500 mt-2.5">
              {answeredCount}/{questions.length} soal terisi
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1 text-[11px] font-mono text-slate-500">
            <p>
              Bahasa:{" "}
              <span className="text-slate-800 font-semibold">
                {currentQuestion ? languageLabel(currentQuestion.language) : "-"}
              </span>
            </p>
            <p>
              Bobot:{" "}
              <span className="text-slate-800 font-semibold">
                {currentQuestion ? currentQuestion.points : "-"} poin
              </span>
            </p>
            <p className="flex items-center gap-1.5">
              {saveState === "saving" && (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <span>Menyimpan...</span>
                </>
              )}
              {saveState === "saved" && (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>
                    Tersimpan{savedAt ? ` ${new Date(savedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}` : ""}
                  </span>
                </>
              )}
              {saveState === "error" && (
                <>
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span className="text-rose-600">Gagal simpan</span>
                </>
              )}
              {saveState === "idle" && <span>Autosave aktif</span>}
            </p>
          </div>

          <button
            type="button"
            onClick={handleSubmitClick}
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
          >
            {isSubmitting ? "Mengumpulkan..." : "Kumpulkan Jawaban"}
          </button>
        </aside>

        <main className="min-w-0 space-y-4">
          {assessmentInstructions && (
            <details className="bg-white border border-slate-200 rounded-2xl p-4">
              <summary className="text-xs font-bold text-slate-800 cursor-pointer">
                Instruksi Asesmen
              </summary>
              <p className="mt-2 text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                {assessmentInstructions}
              </p>
            </details>
          )}

          {currentQuestion ? (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">
                    Soal {activeIndex + 1} dari {questions.length}
                  </span>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-bold">
                      {languageLabel(currentQuestion.language)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#fdf2f4] border border-[#fecdd3] text-[#8a0b26] font-bold">
                      {currentQuestion.points} poin
                    </span>
                  </div>
                </div>
                <OnsitePrompt
                  prompt={currentQuestion.prompt}
                  format={currentQuestion.promptFormat}
                  className="text-sm text-slate-800 leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
                <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold">LIVECODE EDITOR</span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {languageLabel(currentQuestion.language)}
                    </span>
                  </div>
                  <div className="h-[380px] lg:h-[calc(100vh-360px)] lg:min-h-[320px]">
                    <Editor
                      key={currentQuestion.id}
                      height="100%"
                      language={currentQuestion.language}
                      value={
                        currentAnswer.codeTouched
                          ? currentAnswer.code
                          : currentAnswer.code || currentQuestion.starterCode || ""
                      }
                      onChange={(value) =>
                        updateAnswer(currentQuestion.id, { code: value ?? "" })
                      }
                      onMount={(editor) => {
                        let userInteracted = false;
                        const model = editor.getModel();
                        editor.onDidFocusEditorText(() => {
                          userInteracted = true;
                        });
                        editor.onDidChangeModelContent((event) => {
                          if (!userInteracted || event.isFlush) return;
                          const added = event.changes.reduce(
                            (sum, change) => sum + change.text.length,
                            0
                          );
                          if (added <= 0) return;
                          const change = event.changes[0];
                          const detail = change
                            ? {
                                lineStart: change.range.startLineNumber,
                                lineEnd:
                                  change.range.startLineNumber +
                                  (change.text.match(/\n/g) || []).length,
                                snippet: integritySnippet(change.text),
                              }
                            : {};
                          if (added >= 80) {
                            // beri kesempatan onDidPaste menandai paste sebelum dianggap lonjakan
                            window.setTimeout(
                              () =>
                                registerInsertion(
                                  "code",
                                  currentQuestion.id,
                                  added,
                                  detail
                                ),
                              0
                            );
                          } else {
                            registerInsertion("code", currentQuestion.id, added, detail);
                          }
                        });
                        editor.onDidPaste((event) => {
                          const pasted = model ? model.getValueInRange(event.range) : "";
                          const chars = pasted.length;
                          markPaste("code", currentQuestion.id, chars, {
                            lineStart: event.range.startLineNumber,
                            lineEnd: event.range.endLineNumber,
                            snippet: integritySnippet(pasted),
                          });
                        });
                      }}
                      theme="vs-dark"
                      loading={
                        <div className="h-full flex items-center justify-center text-xs text-slate-400">
                          Memuat editor...
                        </div>
                      }
                      options={{
                        minimap: { enabled: false },
                        fontSize: 13,
                        fontFamily: "JetBrains Mono, monospace",
                        lineNumbers: "on",
                        automaticLayout: true,
                        scrollBeyondLastLine: false,
                        tabSize: 4,
                        padding: { top: 12, bottom: 12 },
                        bracketPairColorization: { enabled: true },
                        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
                      }}
                    />
                  </div>
                  {isCurrentGo ? (
                    <div className="border-t border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                        <div className="flex-1 min-w-0">
                          <label
                            htmlFor="onsite-run-stdin"
                            className="block text-[10px] font-mono font-bold text-slate-500 mb-1"
                          >
                            INPUT (STDIN, OPSIONAL)
                          </label>
                          <textarea
                            id="onsite-run-stdin"
                            value={runInputs[currentQuestion.id] || ""}
                            onChange={(e) =>
                              setRunInputs((prev) => ({
                                ...prev,
                                [currentQuestion.id]: e.target.value,
                              }))
                            }
                            rows={2}
                            placeholder="Contoh: 5"
                            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-[#8a0b26] resize-y"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRunClick()}
                          disabled={isCurrentRunning || isSubmitting}
                          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <Play size={13} weight="fill" />
                          <span>{isCurrentRunning ? "Menjalankan..." : "Jalankan"}</span>
                        </button>
                      </div>
                      {currentRunError && (
                        <p className="text-[11px] text-rose-700">{currentRunError}</p>
                      )}
                      {currentRunResult && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span
                              className={`px-2 py-0.5 rounded-full border font-bold ${
                                currentRunResult.exitCode === 0 &&
                                !currentRunResult.timedOut &&
                                !currentRunResult.memoryExceeded &&
                                !currentRunResult.outputLimitExceeded
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : "bg-rose-50 border-rose-200 text-rose-700"
                              }`}
                            >
                              {runResultLabel(currentRunResult)}
                            </span>
                            <span className="text-slate-400">
                              {currentRunResult.durationMs} ms
                            </span>
                          </div>
                          <div>
                            <p className="text-[10px] font-mono text-slate-500 mb-1">
                              STDOUT
                            </p>
                            <pre className="bg-slate-900 text-slate-100 rounded-lg p-2 text-[11px] font-mono overflow-auto max-h-40 whitespace-pre-wrap break-words">
                              {currentRunResult.stdout || "(kosong)"}
                            </pre>
                          </div>
                          {currentRunResult.stderr && (
                            <div>
                              <p className="text-[10px] font-mono text-slate-500 mb-1">
                                STDERR
                              </p>
                              <pre className="bg-rose-950 text-rose-100 rounded-lg p-2 text-[11px] font-mono overflow-auto max-h-40 whitespace-pre-wrap break-words">
                                {currentRunResult.stderr}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                      Runner saat ini hanya tersedia untuk soal berbahasa Go.
                    </div>
                  )}
                </section>

                <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <label
                      htmlFor="onsite-explanation"
                      className="text-[11px] font-mono font-bold text-slate-700"
                    >
                      PENJELASAN SOLUSI
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      {currentAnswer.explanation.length} karakter
                    </span>
                  </div>
                  <textarea
                    id="onsite-explanation"
                    value={currentAnswer.explanation}
                    onChange={(e) => {
                      const next = e.target.value;
                      const previous =
                        answersRef.current[currentQuestion.id]?.explanation || "";
                      const change = describeTextInsertion(previous, next);
                      registerInsertion(
                        "explanation",
                        currentQuestion.id,
                        change.addedChars,
                        {
                          lineStart: change.lineStart,
                          lineEnd: change.lineEnd,
                          snippet: change.snippet,
                        }
                      );
                      updateAnswer(currentQuestion.id, { explanation: next });
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData("text");
                      const target = e.currentTarget;
                      const lineStart = lineNumberAt(
                        target.value,
                        target.selectionStart ?? target.value.length
                      );
                      const lineEnd =
                        lineStart + (pasted.match(/\n/g) || []).length;
                      markPaste("explanation", currentQuestion.id, pasted.length, {
                        lineStart,
                        lineEnd,
                        snippet: integritySnippet(pasted),
                      });
                    }}
                    placeholder="Tuliskan penjelasan logika, kompleksitas, dan cara kerja kode Anda di sini..."
                    className="flex-1 w-full min-h-[220px] lg:min-h-0 h-[380px] lg:h-[calc(100vh-360px)] resize-none p-4 text-sm leading-relaxed text-slate-800 bg-white outline-none focus:ring-2 focus:ring-inset focus:ring-[#8a0b26]/20"
                  />
                </section>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => switchQuestion(activeIndex - 1)}
                  disabled={activeIndex === 0}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
                >
                  <ArrowLeft size={15} weight="bold" />
                  Sebelumnya
                </button>
                <div className="flex items-center gap-2">
                  {activeIndex < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => switchQuestion(activeIndex + 1)}
                      className="px-4 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      Soal Berikutnya
                      <ArrowRight size={15} weight="bold" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSubmitClick}
                      disabled={isSubmitting}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      {isSubmitting ? "Mengumpulkan..." : "Kumpulkan Jawaban"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
              Tidak ada soal pada asesmen ini.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
