export interface OnsiteQuestion {
  id?: string;
  assessmentId?: string;
  position: number;
  prompt: string;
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
  type: "tab_hidden" | "fullscreen_exit" | string;
  at: string;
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
  codeScore: number | null;
  explanationScore: number | null;
  feedback: string;
  updatedAt: string | null;
}

export interface StudentOnsiteQuestion {
  id: string;
  position: number;
  prompt: string;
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

export const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  IN_PROGRESS: "Sedang Mengerjakan",
  SUBMITTED: "Menunggu Review",
  VALIDATED: "Tervalidasi",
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

export function formatCountdown(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
