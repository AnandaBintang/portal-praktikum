import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  ClipboardText,
  Clock,
  MagnifyingGlass,
  SealCheck,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { PRODI_CONFIGS, ProdiType } from "../types/prodi";

type Status = "graded" | "pending" | "open" | "late";

interface CheckItem {
  assignmentId: string;
  week: number | null;
  title: string;
  course: string;
  deadline: string | null;
  isGroupTask: boolean;
  status: Status;
  score: number | null;
  feedback: string | null;
  submittedAt: string | null;
  fileName: string | null;
  gradedAt: string | null;
  daysLate: number;
}

interface CheckResult {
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
}

const STATUS_META: Record<Status, { label: string; className: string; icon: typeof CheckCircle }> = {
  graded: { label: "Tervalidasi", className: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: SealCheck },
  pending: { label: "Menunggu validasi", className: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
  open: { label: "Belum dikumpul", className: "bg-slate-100 text-slate-600 border-slate-200", icon: ClipboardText },
  late: { label: "Terlewat", className: "bg-rose-50 text-rose-700 border-rose-200", icon: XCircle },
};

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

export function StudentCheckPage() {
  const [nim, setNim] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = nim.trim();
    if (!value) {
      setError("Isi NIM terlebih dahulu.");
      setResult(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/check?nim=${encodeURIComponent(value)}`);
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        setResult(null);
        setError(payload?.message || "NIM tidak ditemukan.");
        return;
      }
      setResult(payload.data as CheckResult);
    } catch {
      setResult(null);
      setError("Gagal menghubungi server. Coba lagi sebentar.");
    } finally {
      setLoading(false);
    }
  };

  const prodiLabel = result?.student.prodi ? PRODI_CONFIGS[result.student.prodi]?.name : null;

  // Tautan langsung ke form pengumpulan prodi yang bersangkutan, dengan tugas
  // dan NIM sudah terpilih supaya mahasiswa tidak memilih ulang.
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
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <a href="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#8a0b26]">
            <ArrowLeft size={16} />
            Kembali
          </a>
          <span className="text-xs font-mono uppercase tracking-wider text-slate-400">Cek Tugas</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold tracking-tight">Cek Tugas dan Nilai</h1>
        <p className="mt-2 text-sm text-slate-600">
          Masukkan NIM untuk melihat tugas yang belum dikumpulkan dan nilai yang sudah divalidasi asisten.
        </p>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={nim}
              onChange={(e) => setNim(e.target.value)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="Contoh: 108072600098"
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-[#8a0b26]"
            />
          </div>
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
          <section className="mt-8 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-400">Mahasiswa</p>
              <p className="mt-1 text-lg font-semibold">{result.student.name}</p>
              <p className="mt-1 text-sm text-slate-600">
                {result.student.nim} &middot; {result.student.class}
                {prodiLabel ? ` \u00b7 ${prodiLabel}` : ""}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Total tugas</p>
                <p className="mt-1 text-xl font-bold">{result.summary.total}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Sudah dikumpul</p>
                <p className="mt-1 text-xl font-bold text-emerald-700">{result.summary.submitted}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Belum dikumpul</p>
                <p className="mt-1 text-xl font-bold text-rose-700">{result.summary.notSubmitted}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Rata-rata nilai</p>
                <p className="mt-1 text-xl font-bold">{result.summary.average ?? "-"}</p>
              </div>
            </div>

            <div className="space-y-3">
              {result.items.map((item) => {
                const meta = STATUS_META[item.status];
                const Icon = meta.icon;
                return (
                  <article key={item.assignmentId} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-mono uppercase tracking-wider text-slate-400">
                          {item.week !== null ? `Week ${item.week}` : item.assignmentId}
                          {item.isGroupTask ? " \u00b7 Tugas kelompok" : ""}
                        </p>
                        <h2 className="mt-1 text-sm font-semibold text-slate-900">{item.title}</h2>
                        <p className="mt-1 text-xs text-slate-500">Deadline {formatDay(item.deadline)}</p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}>
                        <Icon size={13} weight="fill" />
                        {meta.label}
                      </span>
                    </div>

                    {item.status === "graded" && (
                      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-xs text-slate-500">Nilai tervalidasi</p>
                        <p className="text-lg font-bold text-slate-900">{item.score}</p>
                        {item.feedback && <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.feedback}</p>}
                        <p className="mt-1 text-[11px] text-slate-400">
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
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
