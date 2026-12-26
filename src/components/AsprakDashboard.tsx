import React, { useState, useMemo, useEffect } from "react";
import { confirmDialog, notify, promptDialog } from "./dialogs";
import {
  FileText,
  CheckCircle,
  Clock,
  WarningCircle,
  FilePdf,
  FileArchive,
  Plus,
  Users,
  DownloadSimple,
  PencilSimple,
  Trash,
  ArrowSquareOut,
  Robot,
  ArrowLeft,
  Trophy,
} from "@phosphor-icons/react";
import { Student } from "../types/student";
import { AssignmentItem } from "./AssignmentModal";
import { SubmissionItem } from "./GradingModal";
import { QuizBonusModal, QuizBonusRecord } from "./QuizBonusModal";
import { SimilarityModal } from "./SimilarityModal";
import { ProdiType, PRODI_CONFIGS } from "../types/prodi";

interface AsprakDashboardProps {
  assignments: AssignmentItem[];
  currentUser?: {
    username: string;
    name: string;
    role: string;
    assignedClasses?: string[];
    prodi?: string[];
  } | null;
  onOpenGradingModal: (submission: SubmissionItem) => void;
  onOpenNewAssignment: () => void;
  onEditAssignment: (asg: AssignmentItem) => void;
  onDeleteAssignment: (id: string) => void;
  onOpenManageStudents: (selectedClass?: string) => void;
  onRefresh: () => void;
  currentProdi?: ProdiType;
  onNavigateHome?: () => void;
  quizBonus?: QuizBonusRecord[];
  /** Berubah setiap data portal dimuat ulang; tabel ikut mengambil ulang halamannya. */
  dataVersion: number;
}

interface MonitoringPage {
  rows: { student: Student; submission: SubmissionItem | null }[];
  total: number;
  page: number;
  pageSize: number;
  summary: Record<string, number>;
  classCounts: Record<string, number>;
  gradingRunning: boolean;
}

const EMPTY_PAGE: MonitoringPage = { rows: [], total: 0, page: 1, pageSize: 25, summary: {}, classCounts: {}, gradingRunning: false };

export const AsprakDashboard: React.FC<AsprakDashboardProps> = ({
  assignments,
  dataVersion,
  currentUser,
  onOpenGradingModal,
  onOpenNewAssignment,
  onEditAssignment,
  onDeleteAssignment,
  onOpenManageStudents,
  onRefresh,
  currentProdi = "informatika",
  onNavigateHome,
  quizBonus = [],
}) => {
  const prodiConfig = PRODI_CONFIGS[currentProdi];

  // User's authorized classes in this prodi
  const userAuthorizedClasses = useMemo(() => {
    if (!currentUser || !currentUser.assignedClasses || currentUser.assignedClasses.includes("*")) {
      return prodiConfig.classes;
    }
    return prodiConfig.classes.filter((c) => currentUser.assignedClasses?.includes(c));
  }, [currentUser, prodiConfig]);

  // Step 1: Selected Class (Class-First approach)
  const [selectedClass, setSelectedClass] = useState<string>(() => {
    return userAuthorizedClasses[0] || prodiConfig.classes[0] || "";
  });

  // Keep selectedClass synchronized if userAuthorizedClasses changes
  useEffect(() => {
    if (!userAuthorizedClasses.includes(selectedClass)) {
      setSelectedClass(userAuthorizedClasses[0] || prodiConfig.classes[0] || "");
    }
  }, [userAuthorizedClasses, selectedClass, prodiConfig]);

  // Step 2: Assignments scoped specifically to the selected class
  const classAssignments = useMemo(() => {
    return assignments.filter((asg) => {
      if (asg.prodi && asg.prodi !== currentProdi) return false;
      if (asg.targetClasses && Array.isArray(asg.targetClasses)) {
        if (asg.targetClasses.includes("*")) return true;
        return asg.targetClasses.includes(selectedClass);
      }
      return true;
    });
  }, [assignments, currentProdi, selectedClass]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");

  // Keep selectedAssignmentId synchronized with classAssignments
  useEffect(() => {
    if (classAssignments.length > 0) {
      const stillValid = classAssignments.some((a) => a.id === selectedAssignmentId);
      if (!stillValid) {
        setSelectedAssignmentId(classAssignments[0].id);
      }
    } else {
      setSelectedAssignmentId("");
    }
  }, [classAssignments, selectedAssignmentId]);

  const activeAssignment = classAssignments.find((a) => a.id === selectedAssignmentId);

  // Search & Status filters
  const [filterStatus, setFilterStatus] = useState<
    "ALL" | "PENDING_REVIEW" | "VALIDATED" | "SUBMITTED" | "NOT_SUBMITTED" | "LATE" | "AI_INDICATED" | "QUIZ_BONUS" | "GROUP"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MonitoringPage>(EMPTY_PAGE);
  const [pollTick, setPollTick] = useState(0);

  // Halaman, filter, pencarian, dan urutan diproses server.
  useEffect(() => {
    if (!selectedClass) return;
    let cancelled = false;
    const params = new URLSearchParams({
      class: selectedClass,
      assignmentId: selectedAssignmentId,
      status: filterStatus,
      q: searchQuery,
      sort,
      page: String(page),
    });
    const timer = setTimeout(async () => {
      try {
        const body = await (await fetch(`/api/monitoring?${params}`)).json();
        if (cancelled) return;
        if (body.success) setData(body.data as MonitoringPage);
        else notify(body.message || "Gagal memuat data monitoring.");
      } catch {
        if (!cancelled) notify("Terjadi kesalahan koneksi.");
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedClass, selectedAssignmentId, filterStatus, searchQuery, sort, page, dataVersion, pollTick]);

  // Ganti kelas, tugas, filter, pencarian, atau urutan: kembali ke halaman pertama.
  useEffect(() => {
    setPage(1);
  }, [selectedClass, selectedAssignmentId, filterStatus, searchQuery, sort]);

  // Daftar lengkap sekelas hanya dibutuhkan saat mengisi bonus quiz.
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [isQuizModalOpen, setIsQuizModalOpen] = useState(false);
  const [isSimilarityOpen, setIsSimilarityOpen] = useState(false);
  const [onTimeSubId, setOnTimeSubId] = useState<string | null>(null);
  const [unlockSubId, setUnlockSubId] = useState<string | null>(null);

  // Hapus status terlambat atas izin pengajar; draf nilai dihitung ulang
  // tanpa potongan waktu di server.
  const handleMarkOnTime = async (sub: SubmissionItem) => {
    const note = await promptDialog({
      title: `Tandai ${sub.studentName} (${sub.studentNim}) tepat waktu?`,
      message: "Status terlambat dihapus dan draf nilai dihitung ulang tanpa potongan.",
      confirmLabel: "Tandai tepat waktu",
      input: { label: "Catatan pengajar (opsional)" },
    });
    if (note === null) return;

    setOnTimeSubId(sub.id);
    try {
      const response = await fetch(`/api/submissions/${sub.id}/on-time`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || "Gagal menandai tepat waktu.");
      }
      onRefresh();
    } catch (err: any) {
      notify(err.message || "Gagal menandai tepat waktu.");
    } finally {
      setOnTimeSubId(null);
    }
  };

  // Selama ada penilaian di latar belakang, muat ulang berkala agar statusnya ikut berubah.
  useEffect(() => {
    if (!data.gradingRunning) return;
    const timer = setTimeout(() => setPollTick((t) => t + 1), 5000);
    return () => clearTimeout(timer);
  }, [data]);

  useEffect(() => {
    if (!isQuizModalOpen) return;
    void fetch(`/api/students?class=${encodeURIComponent(selectedClass)}`)
      .then((res) => res.json())
      .then((body) => setClassStudents(body.success ? body.data : []))
      .catch(() => notify("Terjadi kesalahan koneksi."));
  }, [isQuizModalOpen, selectedClass]);

  const [retrySubId, setRetrySubId] = useState<string | null>(null);
  const handleAiRetry = async (sub: SubmissionItem) => {
    setRetrySubId(sub.id);
    try {
      const response = await fetch(`/api/submissions/${sub.id}/ai-retry`, { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Gagal mencoba ulang penilaian.");
      onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Gagal mencoba ulang penilaian.");
    } finally {
      setRetrySubId(null);
    }
  };

  // Nilai VALIDATED terkunci terhadap pengumpulan ulang; membuka kunci memungkinkan mahasiswa menimpanya satu kali.
  const handleUnlockResubmit = async (sub: SubmissionItem) => {
    const ok = await confirmDialog({
      title: `Buka kunci pengumpulan ulang ${sub.studentName} (${sub.studentNim})?`,
      message: "Mahasiswa dapat mengumpulkan ulang satu kali; nilai tervalidasi akan dihapus dan harus dinilai ulang.",
      confirmLabel: "Buka kunci",
      danger: true,
    });
    if (!ok) return;
    setUnlockSubId(sub.id);
    try {
      const response = await fetch(`/api/submissions/${sub.id}/unlock-resubmit`, { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Gagal membuka kunci.");
      onRefresh();
    } catch (err: any) {
      notify(err.message || "Gagal membuka kunci.");
    } finally {
      setUnlockSubId(null);
    }
  };

  const activeQuizRecord = useMemo(() => {
    return quizBonus.find(
      (r) => r.assignmentId === selectedAssignmentId && r.studentClass === selectedClass
    ) || null;
  }, [quizBonus, selectedAssignmentId, selectedClass]);

  const totalStudents = data.summary.STUDENTS ?? 0;
  const totalSubmitted = data.summary.SUBMITTED ?? 0;
  const totalNotSubmitted = data.summary.NOT_SUBMITTED ?? 0;
  const totalLate = data.summary.LATE ?? 0;
  const totalValidated = data.summary.VALIDATED ?? 0;
  const totalPendingReview = data.summary.PENDING_REVIEW ?? 0;
  const totalAiIndicated = data.summary.AI_INDICATED ?? 0;
  const totalQuizBonus = data.summary.QUIZ_BONUS ?? 0;
  const totalGroup = data.summary.GROUP ?? 0;
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const submissionRate = totalStudents > 0 ? Math.round((totalSubmitted / totalStudents) * 100) : 0;

  // fetch (bukan <a download>) agar sesi yang berakhir tampil sebagai layar login, bukan berkas JSON galat.
  const saveResponse = async (res: Response) => {
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] ?? "rekap-nilai.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadRekapCsv = async (report: "csv" | "onsite-csv") => {
    const res = await fetch(`/api/rekap/${report}?prodi=${currentProdi}&class=${selectedClass}`);
    if (res.ok) await saveResponse(res);
  };

  // Nilai per Modul: peringatkan dulu bila ada laporan yang belum divalidasi.
  const exportModul = async (format: "pdf" | "xlsx" | "csv") => {
    const base = `/api/rekap/modul?class=${encodeURIComponent(selectedClass)}&format=`;
    const failed = "Gagal mengekspor nilai; berkas tidak terunduh.";
    try {
      const check = await fetch(`${base}json`);
      const body = await check.json();
      if (!check.ok || !body.success) return notify(body.message || failed);
      const unvalidated: { modul: string; count: number }[] = body.data.unvalidated;
      if (unvalidated.length > 0) {
        const ok = await confirmDialog({
          title: "Ada nilai yang belum divalidasi",
          message: `${unvalidated.map((u) => `${u.modul}: ${u.count} belum divalidasi`).join("\n")}\n\nNilai draf ikut diekspor tanpa penanda; sel kosong bila belum ada nilai.`,
          confirmLabel: "Tetap export",
        });
        if (!ok) return;
      }
      const res = await fetch(base + format);
      if (!res.ok) return notify(failed);
      await saveResponse(res);
    } catch {
      notify(failed);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Top Header Actions Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono font-bold">
              {prodiConfig.name.toUpperCase()}
            </span>
            {currentUser && (
              <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold uppercase">
                {currentUser.role}: {currentUser.name}
              </span>
            )}
            <span className="text-xs font-mono text-slate-500">
              Kelas Diampu: {userAuthorizedClasses.join(", ")}
            </span>
          </div>
          <h2 className="font-display font-extrabold text-xl text-slate-900 mt-1">
            Dashboard Monitoring & Penilaian Praktikum
          </h2>
          <p className="text-xs text-slate-500">
            Mata Kuliah: {prodiConfig.courseName} ({prodiConfig.name})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onNavigateHome && (
            <button
              onClick={onNavigateHome}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
              title="Kembali ke Landing Page Pemilihan Program Studi"
            >
              <ArrowLeft size={14} weight="bold" />
              <span>Menu Utama</span>
            </button>
          )}

          <button
            onClick={onOpenNewAssignment}
            className="px-3.5 py-2 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={16} weight="bold" />
            <span>Tugas Baru</span>
          </button>

          <button
            onClick={() => onOpenManageStudents(selectedClass)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Users size={16} weight="bold" />
            <span>Kelola Mahasiswa ({totalStudents})</span>
          </button>

          {([["csv", "Unduh Rekap CSV"], ["onsite-csv", "Unduh Nilai Onsite"]] as const).map(([report, label]) => (
            <button
              key={report}
              type="button"
              onClick={() => downloadRekapCsv(report)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadSimple size={16} weight="bold" />
              <span>{label}</span>
            </button>
          ))}

          <details className="relative">
            <summary className="list-none px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer">
              <DownloadSimple size={16} weight="bold" />
              <span>Export</span>
            </summary>
            <div className="absolute right-0 z-20 mt-1 w-32 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
              {(["pdf", "xlsx", "csv"] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    void exportModul(format);
                  }}
                  className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {format.toUpperCase()}
                </button>
              ))}
            </div>
          </details>
        </div>
      </div>

      {/* ── Class-First Selection Panel ── */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
        {/* Step 1: Selection Kelas */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-mono font-bold uppercase text-slate-700 tracking-wider">
              1. PILIH KELAS PRAKTIKUM:
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {userAuthorizedClasses.length > 1
                ? `${userAuthorizedClasses.length} Kelas Diampu`
                : "Single Class"}
            </span>
          </div>

          <div className="flex gap-2.5 flex-wrap">
            {userAuthorizedClasses.map((cls) => {
              const isSelected = selectedClass === cls;
              const count = data.classCounts[cls] ?? 0;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClass(cls)}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2.5 border ${
                    isSelected
                      ? "bg-[#8a0b26] text-white border-[#8a0b26] shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  <span>Kelas {cls}</span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                      isSelected ? "bg-white/20 text-white font-bold" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {count} mhs
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Selection Tugas Pekanan (Filtered by Selected Class) */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-mono font-bold uppercase text-slate-700 tracking-wider">
              2. PILIH TUGAS PEKANAN (WEEK):
            </span>

            {activeAssignment && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsQuizModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 flex items-center gap-1 cursor-pointer transition-colors"
                  title="Input peringkat Quizizz mingguan untuk tugas dan kelas ini"
                >
                  <Trophy size={14} weight="fill" />
                  <span>Bonus Quiz{activeQuizRecord ? " (Terisi)" : ""}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSimilarityOpen(true)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  Kemiripan
                </button>
                <button
                  onClick={() => onEditAssignment(activeAssignment)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <PencilSimple size={14} />
                  <span>Edit Tugas</span>
                </button>
                <button
                  onClick={() => onDeleteAssignment(activeAssignment.id)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Trash size={14} />
                  <span>Hapus</span>
                </button>
              </div>
            )}
          </div>

          {classAssignments.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-slate-500 text-xs">
              Belum ada tugas pekanan yang dibuka untuk Kelas {selectedClass}. Klik &ldquo;Tugas Baru&rdquo; untuk menambahkan tugas.
            </div>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {classAssignments.map((asg) => {
                const isSelected = asg.id === selectedAssignmentId;
                return (
                  <button
                    key={asg.id}
                    onClick={() => setSelectedAssignmentId(asg.id)}
                    className={`min-w-[240px] max-w-xs px-4 py-2.5 rounded-xl text-xs font-semibold transition-all text-left border cursor-pointer shrink-0 ${
                      isSelected
                        ? "bg-[#8a0b26] text-white border-[#8a0b26] shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-[10px] font-mono opacity-80 shrink-0 font-bold">Week {asg.week}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 font-medium ${
                          isSelected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {new Date(asg.deadline).toLocaleDateString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    </div>
                    <p className="font-bold text-xs truncate">{asg.title}</p>
                  </button>
                );
              })}
            </div>
          )}

          {activeAssignment && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <span className="font-bold text-slate-900 text-sm">{activeAssignment.title}</span>
                <span className="font-mono text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px]">
                  Batas Waktu:{" "}
                  {new Date(activeAssignment.deadline).toLocaleString("id-ID", {
                    timeZone: "Asia/Jakarta",
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  WIB
                </span>
              </div>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                {activeAssignment.description}
              </p>
              {activeAssignment.attachmentUrl && (
                <div className="pt-1">
                  <a
                    href={activeAssignment.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-[#8a0b26] hover:underline font-mono font-medium"
                  >
                    <FileText size={15} />
                    <span>Lihat Berkas Lampiran Soal</span>
                    <ArrowSquareOut size={13} />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── KPI Metric Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Total Mahasiswa</span>
            <Users size={16} className="text-[#8a0b26]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900">{totalStudents}</div>
          <p className="text-[11px] text-slate-500 font-mono">
            Terdaftar di Kelas {selectedClass}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Sudah Mengumpulkan</span>
            <CheckCircle size={16} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-600">
            {totalSubmitted} <span className="text-xs font-normal text-slate-500">({submissionRate}%)</span>
          </div>
          <p className="text-[11px] text-slate-500 font-mono">
            {totalValidated} divalidasi, {totalPendingReview} perlu review
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Belum Mengumpulkan</span>
            <WarningCircle size={16} className="text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-600">{totalNotSubmitted}</div>
          <p className="text-[11px] text-slate-500">Menunggu submission</p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Keterlambatan</span>
            <Clock size={16} className="text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-rose-600">{totalLate}</div>
          <p className="text-[11px] text-slate-500">Dikenakan penalti -5/hari</p>
        </div>
      </div>

      {/* ── Student Submission Matrix Table ── */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display font-extrabold text-base text-slate-900">
              Monitoring Penilaian & Pengumpulan Tugas
            </h3>
            <p className="text-xs text-slate-500">
              Menampilkan {data.rows.length} dari {data.total} mahasiswa Kelas {selectedClass} untuk {activeAssignment?.title || "Semua Tugas"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="Cari mahasiswa / NIM..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] w-48 font-sans"
            />

            <select
              aria-label="Filter status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white cursor-pointer font-sans"
            >
              <option value="ALL">Semua Status</option>
              <option value="PENDING_REVIEW">Menunggu Review ({totalPendingReview})</option>
              <option value="VALIDATED">Sudah Divalidasi ({totalValidated})</option>
              <option value="SUBMITTED">Semua Terkumpul ({totalSubmitted})</option>
              <option value="NOT_SUBMITTED">Belum Kumpul ({totalNotSubmitted})</option>
              <option value="LATE">Terlambat ({totalLate})</option>
              <option value="AI_INDICATED">AI Indicated ({totalAiIndicated})</option>
              <option value="QUIZ_BONUS">Bonus Quiz ({totalQuizBonus})</option>
              <option value="GROUP">Kelompok ({totalGroup})</option>
            </select>

            <select
              aria-label="Urutkan"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white cursor-pointer font-sans"
            >
              <option value="name">Urut nama</option>
              <option value="nim">Urut NIM</option>
              <option value="submitted">Terbaru dikumpulkan</option>
              <option value="score">Nilai tertinggi</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-mono text-[11px] border-b border-slate-200">
                <th className="py-3 px-4">NIM</th>
                <th className="py-3 px-4">NAMA MAHASISWA</th>
                <th className="py-3 px-4">STATUS PENGUMPULAN</th>
                <th className="py-3 px-4">WAKTU KUMPUL</th>
                <th className="py-3 px-4">BERKAS PDF</th>
                <th className="py-3 px-4">DRAF SISTEM</th>
                <th className="py-3 px-4">NILAI AKHIR RESMI</th>
                <th className="py-3 px-4 text-right">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    {data === EMPTY_PAGE ? "Memuat data..." : "Tidak ada mahasiswa yang sesuai dengan filter pencarian."}
                  </td>
                </tr>
              ) : (
                data.rows.map((row) => {
                  const sub = row.submission;
                  return (
                    <tr key={row.student.nim} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                        {row.student.nim}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <div className="font-bold">{row.student.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {row.student.class}
                        </div>
                      </td>

                      {/* Status Pengumpulan */}
                      <td className="py-3 px-4">
                        {Boolean(row.submission) ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {Boolean(row.submission?.isLate) ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-mono font-bold flex items-center gap-1">
                                <Clock size={11} weight="bold" />
                                <span>Terlambat ({sub?.daysLate}h)</span>
                              </span>
                            ) : (
                              <span
                                className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono font-bold flex items-center gap-1"
                                title={
                                  sub?.lateOverrideAt
                                    ? `Ditandai tepat waktu oleh ${sub.lateOverrideBy || "pengajar"}: ${sub.lateOverrideNote || ""}`
                                    : undefined
                                }
                              >
                                <CheckCircle size={11} weight="bold" />
                                <span>{sub?.lateOverrideAt ? "Tepat Waktu (Manual)" : "Tepat Waktu"}</span>
                              </span>
                            )}

                            {sub?.isValidated ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100/70 text-emerald-800 border border-emerald-300 text-[10px] font-mono font-bold flex items-center gap-1">
                                <CheckCircle size={11} weight="fill" />
                                <span>Divalidasi</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-mono font-bold flex items-center gap-1">
                                <Clock size={11} weight="bold" />
                                <span>Menunggu Review</span>
                              </span>
                            )}

                            {sub?.isAiIndicated && (
                              <span
                                className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold"
                                title={sub.aiIndicatedReason || "AI Indicated"}
                              >
                                AI Indicated
                              </span>
                            )}

                            {sub?.quizRank ? (
                              <span
                                className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-mono font-bold flex items-center gap-1"
                                title={`Bonus Quizizz oleh ${sub.quizBonusBy || "Pengajar"}`}
                              >
                                <Trophy size={11} weight="fill" />
                                <span>
                                  {Number(sub.quizBonus) === 0
                                    ? `Quiz #${sub.quizRank} Bebas Laprak`
                                    : `Quiz #${sub.quizRank} +${sub.quizBonus}`}
                                </span>
                              </span>
                            ) : null}

                            {sub?.groupId ? (
                              <span
                                className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-300 text-[10px] font-mono font-bold flex items-center gap-1"
                                title={`Kelompok: ${(sub.groupMembers || []).map((m: { nim: string; name: string }) => `${m.nim} ${m.name}`).join(", ")}`}
                              >
                                <Users size={11} weight="fill" />
                                <span>
                                  {sub.isGroupLeader ? "Ketua Kelompok" : "Anggota Kelompok"} ({(sub.groupMembers || []).length || "?"})
                                </span>
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-mono">
                            Belum Kumpul
                          </span>
                        )}
                      </td>

                      {/* Waktu Kumpul */}
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {sub
                          ? new Date(sub.submittedAt).toLocaleDateString("id-ID", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "-"}
                      </td>

                      {/* Berkas PDF */}
                      <td className="py-3 px-4">
                        {sub && sub.filePath ? (
                          <a
                            href={sub.filePath}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#8a0b26] hover:underline font-mono text-[11px] truncate max-w-[140px]"
                            title={sub.fileName}
                          >
                            {sub.fileName.toLowerCase().endsWith(".zip") ? <FileArchive size={15} className="text-amber-700 shrink-0" weight="fill" /> : <FilePdf size={15} className="text-rose-600 shrink-0" weight="fill" />}
                            <span className="truncate">{sub.fileName}</span>
                          </a>
                        ) : sub?.quizRank && Number(sub?.quizBonus) === 0 ? (
                          <span className="text-[11px] font-mono text-amber-700 font-semibold">
                            Bebas Laprak
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono">-</span>
                        )}
                      </td>

                      {/* Draft System Score */}
                      <td className="py-3 px-4 font-mono">
                        {sub && sub.draftScore == null && sub.aiStatus && sub.aiStatus !== "DONE" ? (
                          <div className="space-y-1" title={sub.aiError}>
                            <span className="text-[11px] font-semibold text-amber-700 block">
                              {sub.aiStatus === "QUEUED" ? "Antri dinilai" : sub.aiStatus === "GRADING" ? "Sedang dinilai" : "Belum dinilai otomatis"}
                            </span>
                            {(sub.aiStatus === "FAILED" || sub.aiStatus === "MANUAL") && !sub.isValidated && (
                              <button
                                type="button"
                                onClick={() => handleAiRetry(sub)}
                                disabled={retrySubId === sub.id}
                                className="text-[11px] underline text-[#8a0b26] cursor-pointer disabled:opacity-50"
                              >
                                {retrySubId === sub.id ? "Menilai..." : "Coba ulang"}
                              </button>
                            )}
                          </div>
                        ) : sub ? (
                          <div className="flex items-center gap-1.5" title="Draf rekomendasi sistem (wajib direviu pengajar)">
                            <Robot size={15} className="text-[#8a0b26]" />
                            <span className="text-slate-700 font-bold">
                              {sub.draftScore ?? sub.rawScore ?? "-"}
                            </span>
                            {sub.penaltyPoints > 0 && (
                              <span className="text-[10px] text-rose-600">(-{sub.penaltyPoints})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">-</span>
                        )}
                      </td>

                      {/* Final Score (Official Validated Only) */}
                      <td className="py-3 px-4 font-mono">
                        {sub ? (
                          sub.isValidated && sub.finalScore !== null && sub.finalScore !== undefined ? (
                            <div className="space-y-0.5">
                              <span
                                className={`text-base font-extrabold ${
                                  (currentProdi === "informatika" ? sub.finalScore < 65 : sub.finalScore < 60)
                                    ? "text-rose-600"
                                    : "text-emerald-700"
                                }`}
                              >
                                {sub.finalScore}
                              </span>

                              {/* Remidi badge */}
                              {currentProdi === "informatika" && sub.finalScore < 65 && (
                                <span className="block text-[9px] font-bold text-rose-700 bg-rose-100 border border-rose-200 px-1.5 py-0.2 rounded w-fit uppercase">
                                  Remidi (&lt;65)
                                </span>
                              )}
                              {currentProdi === "bisnis-digital" && sub.finalScore < 60 && (
                                <span className="block text-[9px] font-bold text-rose-700 bg-rose-100 border border-rose-200 px-1.5 py-0.2 rounded w-fit uppercase">
                                  Remidi
                                </span>
                              )}

                              {/* Classification label */}
                              {currentProdi === "informatika" && sub.finalScore >= 65 && (
                                <span className="block text-[9px] font-semibold text-slate-500 font-sans whitespace-nowrap">
                                  {sub.finalScore >= 90
                                    ? "Lengkap & Benar"
                                    : sub.finalScore >= 80
                                    ? "Terstruktur"
                                    : "Punya Flow"}
                                </span>
                              )}
                              {currentProdi === "bisnis-digital" && sub.finalScore >= 60 && (
                                <span className="block text-[9px] font-semibold text-slate-500 font-sans whitespace-nowrap">
                                  {sub.finalScore >= 86
                                    ? "Sangat Baik"
                                    : sub.finalScore >= 71
                                    ? "Baik"
                                    : "Cukup"}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="text-slate-500 font-mono text-sm font-semibold">-</span>
                              <span className="block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wide w-fit">
                                Belum Valid
                              </span>
                            </div>
                          )
                        ) : (
                          <span className="text-sm font-semibold text-slate-500 font-mono">-</span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        {sub ? (
                          <div className="flex flex-col items-end gap-1.5">
                          {sub.isLate && (
                            <button
                              onClick={() => handleMarkOnTime(sub)}
                              disabled={onTimeSubId === sub.id}
                              title="Hapus status terlambat dan hitung ulang draf nilai tanpa potongan"
                              className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                            >
                              {onTimeSubId === sub.id ? "Memproses..." : "Tandai Tepat Waktu"}
                            </button>
                          )}
                          {sub.isLate && (sub.resubmissionCount ?? 0) > 0 && (
                            <span
                              className="px-2 py-1 rounded-lg text-[10px] font-mono text-slate-500 bg-slate-50 border border-slate-200"
                              title="Sudah mengumpulkan ulang. Tinjau dan tandai manual lewat Edit Nilai."
                            >
                              Sudah kumpul ulang, tinjau dulu
                            </span>
                          )}
                          {sub.isValidated && (
                            sub.resubmitUnlockedAt ? (
                              <span
                                className="px-2 py-1 rounded-lg text-[10px] font-mono text-amber-800 bg-amber-50 border border-amber-300"
                                title={`Dibuka oleh ${sub.resubmitUnlockedBy || "pengajar"}`}
                              >
                                Kunci terbuka
                              </span>
                            ) : (
                              <button
                                onClick={() => handleUnlockResubmit(sub)}
                                disabled={unlockSubId === sub.id}
                                title="Izinkan mahasiswa mengumpulkan ulang laporan yang sudah divalidasi"
                                className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                              >
                                {unlockSubId === sub.id ? "Memproses..." : "Buka Kunci Kumpul Ulang"}
                              </button>
                            )
                          )}
                          <button
                            onClick={() => onOpenGradingModal(sub)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-xs transition-colors cursor-pointer ${
                              sub.isValidated
                                ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300"
                                : "bg-[#8a0b26] hover:bg-[#70091f] text-white"
                            }`}
                          >
                            {sub.isValidated ? "Edit Nilai" : "Review & Validasi"}
                          </button>
                          </div>
                        ) : (
                          <span className="text-slate-500 text-[11px] font-mono">N/A</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <nav aria-label="Halaman tabel" className="flex items-center justify-end gap-3 text-xs">
          <button
            type="button"
            onClick={() => setPage(data.page - 1)}
            disabled={data.page <= 1}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
          >
            Sebelumnya
          </button>
          <span className="font-mono text-slate-600">
            Halaman {data.page} / {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage(data.page + 1)}
            disabled={data.page >= pageCount}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
          >
            Berikutnya
          </button>
        </nav>
      </div>

      {isSimilarityOpen && activeAssignment && (
        <SimilarityModal assignmentId={activeAssignment.id} title={activeAssignment.title} onClose={() => setIsSimilarityOpen(false)} />
      )}

      <QuizBonusModal
        isOpen={isQuizModalOpen}
        onClose={() => setIsQuizModalOpen(false)}
        assignment={activeAssignment || null}
        studentClass={selectedClass}
        students={classStudents}
        existingRecord={activeQuizRecord}
        onSaved={onRefresh}
      />
    </div>
  );
};
