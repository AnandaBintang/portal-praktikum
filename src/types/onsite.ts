export type OnsitePromptFormat = "rich" | "markdown";
export type OnsiteMode = "onsite" | "takehome";
export type OnsiteOutputStatus =
  | "MATCH"
  | "MISMATCH"
  | "ERROR"
  | "TIMEOUT"
  | "UNSUPPORTED";

export interface OnsiteQuestion {
  id?: string;
  assessmentId?: string;
  position: number;
  prompt: string;
  promptFormat?: OnsitePromptFormat;
  language: string;
  starterCode: string;
  points: number;
}

export interface OnsiteStats {
  totalAttempts: number;
  inProgress: number;
  submitted: number;
  validated: number;
}

export interface OnsiteAssessment {
  id: string;
  title: string;
  instructions: string;
  prodi: string;
  targetClasses: string[];
  mode: OnsiteMode;
  durationMinutes: number;
  joinCode: string;
  status: "DRAFT" | "LIVE" | "CLOSED";
  startedAt: string | null;
  endsAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  questions: OnsiteQuestion[];
  isExpired?: boolean;
  remainingSeconds?: number;
  serverNow?: string;
  stats?: OnsiteStats;
}

export interface OnsiteIntegrityEvent {
  type:
    | "tab_hidden"
    | "fullscreen_exit"
    | "code_paste"
    | "explanation_paste"
    | "code_rapid_insert"
    | "explanation_rapid_insert"
    | "explanation_style_flag"
    | string;
  at: string;
  field?: "code" | "explanation" | string;
  chars?: number;
  addedChars?: number;
  windowMs?: number;
  source?: "client" | "server" | string;
  questionId?: string;
  lineStart?: number;
  lineEnd?: number;
  snippet?: string;
  score?: number;
  reasons?: string[];
}

export interface OnsiteAttempt {
  id: string;
  assessmentId: string;
  studentNim: string;
  studentName: string;
  studentClass: string;
  prodi: string;
  status: "IN_PROGRESS" | "SUBMITTED" | "VALIDATED";
  startedAt: string | null;
  lastSavedAt: string | null;
  submittedAt: string | null;
  finalScore: number | null;
  validatedAt: string | null;
  validatedBy: string | null;
  integrityEvents: OnsiteIntegrityEvent[];
}

export interface OnsiteAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  code: string;
  explanation: string;
  expectedInput: string | null;
  expectedOutput: string | null;
  actualOutput: string | null;
  outputStatus: OnsiteOutputStatus | null;
  autoGradeNote: string | null;
  codeScore: number | null;
  explanationScore: number | null;
  feedback: string;
  updatedAt: string | null;
}

export interface StudentOnsiteQuestion {
  id: string;
  position: number;
  prompt: string;
  promptFormat?: OnsitePromptFormat;
  language: string;
  starterCode: string;
  points: number;
}

export interface StudentOnsiteAnswer {
  questionId: string;
  code: string;
  explanation: string;
  updatedAt: string | null;
}

export interface StudentOnsiteLivePayload {
  submitted: false;
  serverNow: string;
  assessment: {
    id: string;
    title: string;
    instructions: string;
    mode?: OnsiteMode;
    durationMinutes: number;
    startedAt: string | null;
    endsAt: string;
    serverNow: string;
  };
  attempt: {
    id: string;
    status: "IN_PROGRESS";
    startedAt: string | null;
    lastSavedAt: string | null;
    submittedAt: string | null;
  };
  questions: StudentOnsiteQuestion[];
  answers: StudentOnsiteAnswer[];
}

export interface StudentOnsiteSubmittedPayload {
  submitted: true;
  serverNow: string;
  assessment: {
    id: string;
    title: string;
    endsAt: string | null;
  };
  attempt: {
    id: string;
    status: "SUBMITTED" | "VALIDATED";
    submittedAt: string | null;
  };
}

export const ONSITE_LANGUAGES = [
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

export const ONSITE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  LIVE: "Live",
  CLOSED: "Selesai",
};

export const ONSITE_MODE_LABELS: Record<string, string> = {
  onsite: "Onsite",
  takehome: "Take-home",
};

export const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  IN_PROGRESS: "Sedang Mengerjakan",
  SUBMITTED: "Menunggu Review",
  VALIDATED: "Tervalidasi",
};

export const ONSITE_OUTPUT_STATUS_LABELS: Record<string, string> = {
  MATCH: "Sesuai deskripsi",
  MISMATCH: "Tidak sesuai deskripsi",
  ERROR: "Kode gagal dikompilasi",
  TIMEOUT: "Kode timeout",
  UNSUPPORTED: "Auto-grade tidak tersedia",
};

export function formatOnsiteDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatOnsiteDateTimeDetail(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatCountdown(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

const SUSPICIOUS_INTEGRITY_TYPES: Record<string, true> = {
  code_paste: true,
  explanation_paste: true,
  code_rapid_insert: true,
  explanation_rapid_insert: true,
  explanation_style_flag: true,
};

const INTEGRITY_REASON_LABELS: Record<string, string> = {
  em_dash: "em dash",
  formal_connectors: "konektor formal",
  uniform_sentences: "kalimat seragam",
  bullet_structure: "struktur bullet",
};

export function isSuspiciousIntegrityEvent(event: OnsiteIntegrityEvent): boolean {
  return Boolean(SUSPICIOUS_INTEGRITY_TYPES[event.type]);
}

export function formatIntegrityEventLabel(
  event: OnsiteIntegrityEvent,
  questionNumber?: number
): string {
  const fieldLabel = event.field === "code" ? "kode" : "penjelasan";
  const prefix = questionNumber ? `Soal #${questionNumber} · ` : "";
  switch (event.type) {
    case "tab_hidden":
      return "Pindah tab";
    case "fullscreen_exit":
      return "Keluar fullscreen";
    case "code_paste":
    case "explanation_paste":
      return `${prefix}Paste ${fieldLabel} · ${event.chars ?? 0} karakter`;
    case "code_rapid_insert":
    case "explanation_rapid_insert": {
      const windowText = event.windowMs
        ? event.windowMs >= 1000
          ? `${Math.round(event.windowMs / 100) / 10} dtk`
          : `${event.windowMs} ms`
        : "";
      const sourceText = event.source === "server" ? " · server" : "";
      return `${prefix}Lonjakan ${fieldLabel} · +${event.addedChars ?? 0} karakter${
        windowText ? ` / ${windowText}` : ""
      }${sourceText}`;
    }
    case "explanation_style_flag": {
      const reasonText = (event.reasons || [])
        .map((reason) => INTEGRITY_REASON_LABELS[reason] || reason)
        .join(", ");
      return `${prefix}Gaya penjelasan formal/AI-like · skor ${event.score ?? 0}${
        reasonText ? ` (${reasonText})` : ""
      }`;
    }
    default:
      return event.type;
  }
}

export function formatIntegrityReasons(reasons?: string[]): string {
  return (reasons || [])
    .map((reason) => INTEGRITY_REASON_LABELS[reason] || reason)
    .join(", ");
}
