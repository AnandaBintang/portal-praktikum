import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowsDownUp,
  CaretDown,
  CheckCircle,
  ClipboardText,
  Clock,
  Funnel,
  MagnifyingGlass,
  SealCheck,
  WarningCircle,
  X,
  XCircle,
} from "@phosphor-icons/react";
import { PRODI_CONFIGS, ProdiType } from "../types/prodi";
import { ContactSettings, type Contact } from "./ContactSettings";

type ReportStatus = "graded" | "pending" | "open" | "late";
type OnsiteStatus = "validated" | "pending" | "in_progress" | "not_started";
type ActiveTab = "reports" | "onsite";

interface CheckItem {
  assignmentId: string;
  week: number | null;
  title: string;
  course: string;
  deadline: string | null;
  isGroupTask: boolean;
  status: ReportStatus;
  score: number | null;
  feedback: string | null;
  submittedAt: string | null;
  fileName: string | null;
  gradedAt: string | null;
  daysLate: number;
}

interface AssessmentQuestionResult {
  questionId: string;
  position: number;
  points: number | null;
  codeScore: number | null;
  explanationScore: number | null;
  feedback: string;
}

interface OnsiteCheckItem {
  assessmentId: string;
  title: string;
  mode: "onsite" | "takehome";
  durationMinutes: number;
  deadline: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  validatedAt: string | null;
  status: OnsiteStatus;
  score: number | null;
  questionResults: AssessmentQuestionResult[];
}

interface OnsiteCheckSummary {
  total: number;
  validated: number;
  pending: number;
  inProgress: number;
  notStarted: number;
  average: number | null;
}

interface CheckResult {
  contact: Contact;
  student: { nim: string; name: string; class: string; prodi: ProdiType | null };
  summary: {
    total: number;
    graded: number;
    pending: number;
    open: number;
    late: number;
    submitted: number;
    notSubmitted: number;
    average: number | null;
  };
  items: CheckItem[];
  onsite?: {
    summary: OnsiteCheckSummary;
    items: OnsiteCheckItem[];
  };
}

const STATUS_META: Record<
  ReportStatus,
  { label: string; className: string; icon: typeof CheckCircle }
> = {
  graded: {
    label: "Tervalidasi",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: SealCheck,
  },
  pending: {
    label: "Menunggu validasi",
    className: "bg-amber-50 text-amber-700 border-amber-200",
    icon: Clock,
  },
  open: {
    label: "Belum dikumpul",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    icon: ClipboardText,
  },
  late: {
    label: "Terlewat",
    className: "bg-rose-50 text-rose-700 border-rose-200",
    icon: XCircle,
  },
};

const ONSITE_STATUS_META: Record<
  OnsiteStatus,
  { label: string; className: string; icon: typeof CheckCircle }
> = {
  validated: {
    label: "Tervalidasi",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: SealCheck,
  },
  pending: {
    label: "Menunggu validasi",
    className: "bg-amber-50 text-amber-700 border-amber-200",
    icon: Clock,
  },
  in_progress: {
    label: "Sedang dikerjakan",
    className: "bg-sky-50 text-sky-700 border-sky-200",
    icon: Clock,
  },
  not_started: {
    label: "Belum dikerjakan",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    icon: ClipboardText,
  },
};

const REPORT_STATUS_OPTIONS: { value: ReportStatus | "all"; label: string }[] = [
  { value: "all", label: "Semua status" },
  { value: "graded", label: "Tervalidasi" },
  { value: "pending", label: "Menunggu validasi" },
  { value: "open", label: "Belum dikumpul" },
  { value: "late", label: "Terlewat" },
];

const ONSITE_STATUS_OPTIONS: { value: OnsiteStatus | "all"; label: string }[] = [
  { value: "all", label: "Semua status" },
  { value: "validated", label: "Tervalidasi" },
  { value: "pending", label: "Menunggu validasi" },
  { value: "in_progress", label: "Sedang dikerjakan" },
  { value: "not_started", label: "Belum dikerjakan" },
];

const REPORT_SORT_OPTIONS = [
  { value: "default", label: "Urutan default (week)" },
  { value: "deadline_asc", label: "Deadline terdekat" },
  { value: "deadline_desc", label: "Deadline terjauh" },
  { value: "score_desc", label: "Nilai tertinggi" },
  { value: "score_asc", label: "Nilai terendah" },
  { value: "title_asc", label: "Judul A-Z" },
];

const ONSITE_SORT_OPTIONS = [
  { value: "default", label: "Urutan default" },
  { value: "deadline_asc", label: "Deadline terdekat" },
  { value: "deadline_desc", label: "Deadline terjauh" },
  { value: "score_desc", label: "Nilai tertinggi" },
  { value: "score_asc", label: "Nilai terendah" },
  { value: "latest", label: "Terbaru dikerjakan" },
  { value: "title_asc", label: "Judul A-Z" },
];

function formatDateTime(value: string | null) {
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

function formatDay(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function timeValue(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? null : time;
}

function sortReports(items: CheckItem[], sortBy: string) {
  const sorted = items.slice();
  if (sortBy === "default") return sorted;
  if (sortBy === "title_asc") {
    return sorted.sort((a, b) => a.title.localeCompare(b.title));
  }
  if (sortBy === "score_desc" || sortBy === "score_asc") {
    return sorted.sort((a, b) => {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return sortBy === "score_desc" ? b.score - a.score : a.score - b.score;
    });
  }
  const direction = sortBy === "deadline_desc" ? -1 : 1;
  return sorted.sort((a, b) => {
    const aTime = timeValue(a.deadline);
    const bTime = timeValue(b.deadline);
    if (aTime === null && bTime === null) return 0;
    if (aTime === null) return 1;
    if (bTime === null) return -1;
    return (aTime - bTime) * direction;
  });
}

function sortOnsite(items: OnsiteCheckItem[], sortBy: string) {
  const sorted = items.slice();
  if (sortBy === "default") return sorted;
  if (sortBy === "title_asc") {
    return sorted.sort((a, b) => a.title.localeCompare(b.title));
  }
  if (sortBy === "score_desc" || sortBy === "score_asc") {
    return sorted.sort((a, b) => {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return sortBy === "score_desc" ? b.score - a.score : a.score - b.score;
    });
  }
  if (sortBy === "latest") {
    return sorted.sort((a, b) => {
      const aTime = timeValue(a.validatedAt || a.submittedAt || a.startedAt);
      const bTime = timeValue(b.validatedAt || b.submittedAt || b.startedAt);
      return (bTime ?? 0) - (aTime ?? 0);
    });
  }
  const direction = sortBy === "deadline_desc" ? -1 : 1;
  return sorted.sort((a, b) => {
    const aTime = timeValue(a.deadline);
    const bTime = timeValue(b.deadline);
    if (aTime === null && bTime === null) return 0;
    if (aTime === null) return 1;
    if (bTime === null) return -1;
    return (aTime - bTime) * direction;
  });
}

const EMPTY_ONSITE_SUMMARY: OnsiteCheckSummary = {
  total: 0,
  validated: 0,
  pending: 0,
  inProgress: 0,
  notStarted: 0,
  average: null,
};

export function StudentCheckPage() {
  const [nim, setNim] = useState("");
  const [pin, setPin] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<ActiveTab>("reports");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState("default");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = nim.trim();
    if (!value || !pin) {
      setError("Isi NIM dan PIN terlebih dahulu.");
      setResult(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim: value, pin }),
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setResult(null);
        setError(payload?.message || "NIM atau PIN salah.");
        return;
      }
      const next = payload.data as CheckResult;
      setPin("");
      setResult(next);
      setActiveTab(
        (next.items?.length ?? 0) === 0 && (next.onsite?.items?.length ?? 0) > 0
          ? "onsite"
          : "reports"
      );
      setSearch("");
      setStatusFilter("all");
      setSortBy("default");
    } catch {
      setResult(null);
      setError("Gagal menghubungi server. Coba lagi sebentar.");
    } finally {
      setLoading(false);
    }
  };

  const prodiLabel = result?.student.prodi ? PRODI_CONFIGS[result.student.prodi]?.name : null;
  const reportItems = result?.items ?? [];
  const onsite = result?.onsite ?? { summary: EMPTY_ONSITE_SUMMARY, items: [] };
  const onsiteItems = onsite.items;
  const onsiteSummary = onsite.summary;

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setSearch("");
    setStatusFilter("all");
    setSortBy("default");
  };

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setSortBy("default");
  };

  const filteredReports = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = reportItems.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!query) return true;
      return `${item.title} ${item.week ?? ""} ${item.course} ${item.assignmentId}`
        .toLowerCase()
        .includes(query);
    });
    return sortReports(filtered, sortBy);
  }, [reportItems, search, statusFilter, sortBy]);

  const filteredOnsite = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = onsiteItems.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!query) return true;
      return `${item.title} ${item.mode === "takehome" ? "take-home" : "onsite"}`
        .toLowerCase()
        .includes(query);
    });
    return sortOnsite(filtered, sortBy);
  }, [onsiteItems, search, statusFilter, sortBy]);

  const activeListCount = activeTab === "reports" ? reportItems.length : onsiteItems.length;
  const visibleCount = activeTab === "reports" ? filteredReports.length : filteredOnsite.length;
  const activeStatusOptions = activeTab === "reports" ? REPORT_STATUS_OPTIONS : ONSITE_STATUS_OPTIONS;
  const activeSortOptions = activeTab === "reports" ? REPORT_SORT_OPTIONS : ONSITE_SORT_OPTIONS;
  const hasActiveFilters = search.trim() !== "" || statusFilter !== "all" || sortBy !== "default";

  const formLink = (item: CheckItem) => {
    const prodi = result?.student.prodi;
    if (!result || !prodi) return null;
    const slug = PRODI_CONFIGS[prodi]?.slug;
    if (!slug) return null;
    const params = new URLSearchParams({ tugas: item.assignmentId, nim: result.student.nim });
    return `/${slug}?${params.toString()}`;
  };

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-[#0f172a]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <a href="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#8a0b26]">
            <ArrowLeft size={16} />
            Kembali
          </a>
          <span className="text-xs font-mono uppercase tracking-wider text-slate-500">Cek Tugas &amp; Asesmen</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="text-2xl font-bold tracking-tight">Cek Laporan &amp; Nilai Asesmen</h1>
        <p className="mt-2 text-sm text-slate-600">
          Masukkan NIM dan PIN untuk melihat laporan praktikum, nilai asesmen onsite, dan catatan yang sudah divalidasi pengelola. PIN dibagikan oleh asisten praktikum.
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={nim}
              onChange={(e) => setNim(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="Contoh: 108072600098"
              aria-label="NIM mahasiswa"
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-[#8a0b26]"
            />
          </div>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoComplete="current-password"
            placeholder="PIN"
            aria-label="PIN mahasiswa"
            className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-[#8a0b26] sm:w-44"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-[#8a0b26] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6f0820] disabled:opacity-60"
          >
            {loading ? "Mencari..." : "Cek"}
          </button>
        </form>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <WarningCircle size={18} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <section className="mt-8 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500">Mahasiswa</p>
              <p className="mt-1 text-lg font-semibold">{result.student.name}</p>
              <p className="mt-1 text-sm text-slate-600">
                {result.student.nim} &middot; {result.student.class}
                {prodiLabel ? ` \u00b7 ${prodiLabel}` : ""}
              </p>
            </div>

            <ContactSettings key={result.student.nim} nim={result.student.nim} initial={result.contact} />

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2">
                  <ClipboardText size={16} className="text-[#8a0b26]" />
                  <p className="text-xs font-semibold text-slate-700">Laporan Praktikum</p>
                </div>
                <p className="mt-2 text-2xl font-bold">{result.summary.total}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {result.summary.graded} tervalidasi &middot; {result.summary.pending} menunggu &middot;{" "}
                  {result.summary.notSubmitted} belum dikumpul &middot; rata-rata{" "}
                  <span className="font-semibold text-slate-700">{result.summary.average ?? "-"}</span>
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2">
                  <SealCheck size={16} className="text-sky-600" />
                  <p className="text-xs font-semibold text-slate-700">Asesmen Onsite</p>
                </div>
                <p className="mt-2 text-2xl font-bold">{onsiteSummary.total}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {onsiteSummary.validated} tervalidasi &middot; {onsiteSummary.pending} menunggu &middot;{" "}
                  {onsiteSummary.inProgress} berjalan &middot; {onsiteSummary.notStarted} belum mulai &middot;
                  rata-rata <span className="font-semibold text-slate-700">{onsiteSummary.average ?? "-"}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
              <button
                type="button"
                aria-pressed={activeTab === "reports"}
                onClick={() => switchTab("reports")}
                className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                  activeTab === "reports"
                    ? "border-[#8a0b26] text-[#8a0b26]"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <ClipboardText size={16} />
                Laporan Praktikum
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {reportItems.length}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "onsite"}
                onClick={() => switchTab("onsite")}
                className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                  activeTab === "onsite"
                    ? "border-sky-600 text-sky-700"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <SealCheck size={16} />
                Asesmen Onsite
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {onsiteItems.length}
                </span>
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <div className="relative min-w-0 flex-1">
                  <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={activeTab === "reports" ? "Cari judul, week, atau mata kuliah..." : "Cari judul asesmen..."}
                    aria-label="Cari item"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-8 text-xs outline-none focus:border-[#8a0b26]"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-600">
                  <Funnel size={14} className="shrink-0 text-slate-500" />
                  <span className="sr-only">Filter status</span>
                  <select
                    aria-label="Filter status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="min-w-0 bg-transparent text-xs outline-none"
                  >
                    {activeStatusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-600">
                  <ArrowsDownUp size={14} className="shrink-0 text-slate-500" />
                  <span className="sr-only">Urutkan</span>
                  <select
                    aria-label="Urutkan"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="min-w-0 bg-transparent text-xs outline-none"
                  >
                    {activeSortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-[11px] text-slate-500">
                  Menampilkan {visibleCount} dari {activeListCount} item
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] font-semibold text-[#8a0b26] hover:underline"
                  >
                    Reset filter
                  </button>
                )}
              </div>
            </div>

            {activeTab === "reports" ? (
              <div className="space-y-3">
                {visibleCount === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {reportItems.length === 0
                      ? "Belum ada tugas laporan praktikum untuk kelas ini."
                      : "Tidak ada laporan yang cocok dengan pencarian atau filter."}
                    {reportItems.length > 0 && hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-2 block w-full text-xs font-semibold text-[#8a0b26] hover:underline"
                      >
                        Reset filter
                      </button>
                    )}
                  </div>
                ) : (
                  filteredReports.map((item) => {
                    const meta = STATUS_META[item.status];
                    const Icon = meta.icon;
                    return (
                      <article key={item.assignmentId} className="rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                              {item.week !== null ? `Week ${item.week}` : item.assignmentId}
                              {item.isGroupTask ? " \u00b7 Tugas kelompok" : ""}
                            </p>
                            <h2 className="mt-1 text-sm font-semibold text-slate-900">{item.title}</h2>
                            <p className="mt-1 text-xs text-slate-500">Deadline {formatDay(item.deadline)}</p>
                          </div>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}>
                            <Icon size={13} weight="fill" />
                            {meta.label}
                          </span>
                        </div>

                        {item.status === "graded" && (
                          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2">
                            <p className="text-xs text-slate-500">Nilai tervalidasi</p>
                            <p className="text-lg font-bold text-slate-900">{item.score}</p>
                            {item.feedback && <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{item.feedback}</p>}
                            <p className="mt-1 text-[11px] text-slate-500">
                              Dikumpul {formatDateTime(item.submittedAt)}
                              {item.daysLate > 0 ? ` (terlambat ${item.daysLate} hari)` : ""} &middot; divalidasi {formatDateTime(item.gradedAt)}
                            </p>
                          </div>
                        )}

                        {item.status === "pending" && (
                          <p className="mt-3 text-xs text-slate-600">
                            Sudah dikumpul {formatDateTime(item.submittedAt)}
                            {item.daysLate > 0 ? ` (terlambat ${item.daysLate} hari)` : ""}. Nilai akan tampil setelah divalidasi asisten.
                          </p>
                        )}

                        {item.status === "open" && (
                          <p className="mt-3 text-xs text-slate-600">
                            Belum ada berkas yang masuk. Masih bisa dikumpulkan sampai {formatDay(item.deadline)}.
                          </p>
                        )}

                        {item.status === "late" && (
                          <p className="mt-3 text-xs text-rose-700">
                            Belum dikumpulkan dan sudah melewati deadline
                            {item.daysLate > 0 ? ` ${item.daysLate} hari` : ""}. Masih bisa dikumpulkan dengan konsekuensi pengurangan nilai.
                          </p>
                        )}

                        {formLink(item) && (
                          <a
                            href={formLink(item)!}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#fecdd3] bg-[#fdf2f4] px-3 py-2 text-xs font-semibold text-[#8a0b26] transition-colors hover:border-[#8a0b26] hover:bg-white"
                          >
                            {item.status === "open" || item.status === "late"
                              ? "Kumpulkan sekarang"
                              : "Buka form pengumpulan"}
                            <ArrowRight size={14} weight="bold" />
                          </a>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleCount === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {onsiteItems.length === 0
                      ? "Belum ada asesmen onsite untuk kelas ini."
                      : "Tidak ada asesmen yang cocok dengan pencarian atau filter."}
                    {onsiteItems.length > 0 && hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-2 block w-full text-xs font-semibold text-[#8a0b26] hover:underline"
                      >
                        Reset filter
                      </button>
                    )}
                  </div>
                ) : (
                  filteredOnsite.map((item) => {
                    const meta = ONSITE_STATUS_META[item.status];
                    const Icon = meta.icon;
                    const deadlineTime = timeValue(item.deadline);
                    const deadlinePassed = deadlineTime !== null && deadlineTime < Date.now();
                    return (
                      <article key={item.assessmentId} className="rounded-2xl border border-slate-200 bg-white p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">
                                Asesmen
                              </span>
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                                {item.mode === "takehome" ? "Take-home" : "Onsite"}
                              </span>
                            </div>
                            <h2 className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</h2>
                            <p className="mt-1 text-xs text-slate-500">
                              {item.durationMinutes > 0 ? `Durasi ${item.durationMinutes} menit` : "Tanpa durasi"}
                              {item.deadline ? ` \u00b7 Deadline ${formatDay(item.deadline)}` : ""}
                            </p>
                          </div>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}>
                            <Icon size={13} weight="fill" />
                            {meta.label}
                          </span>
                        </div>

                        {item.status === "validated" && (
                          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2">
                            <div className="flex flex-wrap items-end justify-between gap-2">
                              <div>
                                <p className="text-xs text-slate-500">Nilai asesmen tervalidasi</p>
                                <p className="text-lg font-bold text-slate-900">{item.score ?? "-"}</p>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                Dikumpul {formatDateTime(item.submittedAt)} &middot; divalidasi {formatDateTime(item.validatedAt)}
                              </p>
                            </div>
                            {item.questionResults.length > 0 && (
                              <details className="group mt-3 rounded-lg border border-slate-200 bg-white">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-700">
                                  <span>Rincian nilai &amp; catatan ({item.questionResults.length} soal)</span>
                                  <CaretDown size={14} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                                </summary>
                                <div className="space-y-2 border-t border-slate-100 p-3">
                                  {item.questionResults.map((question, index) => (
                                    <div key={question.questionId} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-semibold text-slate-800">
                                          Soal #{question.position || index + 1}
                                          {question.points !== null ? ` \u00b7 ${question.points} poin` : ""}
                                        </p>
                                        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                                            Kode {question.codeScore ?? "-"}
                                          </span>
                                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                                            Penjelasan {question.explanationScore ?? "-"}
                                          </span>
                                        </div>
                                      </div>
                                      {question.feedback ? (
                                        <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                                          <span className="font-semibold text-slate-700">Catatan: </span>
                                          {question.feedback}
                                        </p>
                                      ) : (
                                        <p className="mt-2 text-xs text-slate-500">Belum ada catatan.</p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        )}

                        {item.status === "pending" && (
                          <p className="mt-3 text-xs text-slate-600">
                            Sudah dikumpulkan {formatDateTime(item.submittedAt)}. Nilai dan catatan akan tampil setelah divalidasi pengelola.
                          </p>
                        )}

                        {item.status === "in_progress" && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-slate-600">
                              Percobaan sedang dikerjakan
                              {item.startedAt ? ` sejak ${formatDateTime(item.startedAt)}` : ""}.
                            </p>
                            <a
                              href="/onsite"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-white"
                            >
                              Buka halaman asesmen
                              <ArrowRight size={14} weight="bold" />
                            </a>
                          </div>
                        )}

                        {item.status === "not_started" && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-slate-600">
                              {deadlinePassed
                                ? "Belum ada percobaan dan batas waktu sudah lewat."
                                : "Belum ada percobaan untuk asesmen ini."}
                            </p>
                            {!deadlinePassed && (
                              <a
                                href="/onsite"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
                              >
                                Buka halaman asesmen
                                <ArrowRight size={14} weight="bold" />
                              </a>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
