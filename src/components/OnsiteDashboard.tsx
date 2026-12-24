import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmDialog, notify, promptDialog } from "./dialogs";
import {
  ArrowsClockwise,
  CheckCircle,
  Clock,
  Key,
  PencilSimple,
  Play,
  Plus,
  Stop,
  Timer,
  Trash,
  Users,
  WarningCircle,
} from "@phosphor-icons/react";
import { PRODI_CONFIGS, type ProdiType } from "../types/prodi";
import {
  ATTEMPT_STATUS_LABELS,
  formatCountdown,
  formatOnsiteDateTime,
  isSuspiciousIntegrityEvent,
  ONSITE_MODE_LABELS,
  ONSITE_STATUS_LABELS,
  type OnsiteAssessment,
  type OnsiteAttempt,
} from "../types/onsite";
import { OnsitePrompt } from "./OnsitePrompt";
import { OnsiteAssessmentModal } from "./OnsiteAssessmentModal";
import { OnsiteReviewModal } from "./OnsiteReviewModal";

interface OnsiteDashboardProps {
  currentUser: {
    username: string;
    name: string;
    role: string;
    assignedClasses?: string[];
    prodi?: string[];
  };
  currentProdi: ProdiType;
}

export function OnsiteDashboard({ currentUser, currentProdi }: OnsiteDashboardProps) {
  const prodiConfig = PRODI_CONFIGS[currentProdi];

  const userAuthorizedClasses = useMemo(() => {
    if (!currentUser.assignedClasses || currentUser.assignedClasses.includes("*")) {
      return prodiConfig.classes;
    }
    const filtered = prodiConfig.classes.filter((c) =>
      currentUser.assignedClasses?.includes(c)
    );
    return filtered.length > 0 ? filtered : prodiConfig.classes;
  }, [currentUser.assignedClasses, prodiConfig]);

  const [assessments, setAssessments] = useState<OnsiteAssessment[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [serverOffset, setServerOffset] = useState(0);
  const [tick, setTick] = useState(() => Date.now());

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAssessment, setEditingAssessment] = useState<OnsiteAssessment | null>(null);

  const [selectedAssessmentId, setSelectedAssessmentId] = useState("");
  const [attempts, setAttempts] = useState<OnsiteAttempt[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsError, setAttemptsError] = useState("");
  const [reviewTarget, setReviewTarget] = useState<{
    assessmentId: string;
    attempt: OnsiteAttempt;
  } | null>(null);

  const fetchAssessments = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/onsite?prodi=${encodeURIComponent(currentProdi)}`
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal memuat asesmen onsite.");
      }
      const data = payload.data as OnsiteAssessment[];
      setAssessments(data);
      const serverNow = data.find((a) => a.serverNow)?.serverNow;
      if (serverNow) setServerOffset(new Date(serverNow).getTime() - Date.now());
      setTick(Date.now());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memuat asesmen onsite.");
    } finally {
      setIsLoading(false);
    }
  }, [currentProdi]);

  useEffect(() => {
    void fetchAssessments();
  }, [fetchAssessments]);

  useEffect(() => {
    const hasLive = assessments.some((a) => a.status === "LIVE");
    if (!hasLive) return;
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [assessments]);

  const loadAttempts = useCallback(
    async (assessmentId: string, silent = false) => {
      if (!assessmentId) {
        setAttempts([]);
        return;
      }
      if (!silent) setAttemptsLoading(true);
      setAttemptsError("");
      try {
        const res = await fetch(`/api/onsite/${assessmentId}/attempts`);
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(payload.message || "Gagal memuat percobaan mahasiswa.");
        }
        setAttempts(payload.data as OnsiteAttempt[]);
      } catch (err) {
        setAttemptsError(err instanceof Error ? err.message : "Gagal memuat percobaan.");
      } finally {
        setAttemptsLoading(false);
      }
    },
    []
  );

  const refreshAll = async () => {
    await fetchAssessments();
    if (selectedAssessmentId) {
      await loadAttempts(selectedAssessmentId, true);
    }
  };

  const filteredAssessments = useMemo(() => {
    if (selectedClass === "ALL") return assessments;
    return assessments.filter(
      (a) => a.targetClasses.includes("*") || a.targetClasses.includes(selectedClass)
    );
  }, [assessments, selectedClass]);

  const selectedAssessment = assessments.find((a) => a.id === selectedAssessmentId) || null;

  const selectAssessment = (assessmentId: string) => {
    if (selectedAssessmentId === assessmentId) {
      setSelectedAssessmentId("");
      setAttempts([]);
      return;
    }
    setSelectedAssessmentId(assessmentId);
    void loadAttempts(assessmentId);
  };

  const remainingFor = (assessment: OnsiteAssessment) => {
    if (!assessment.endsAt || assessment.status !== "LIVE") return 0;
    return Math.max(
      0,
      Math.floor(
        (new Date(assessment.endsAt).getTime() - (tick + serverOffset)) / 1000
      )
    );
  };

  const runAction = async (url: string, options: RequestInit, fallbackMessage: string) => {
    try {
      const res = await fetch(url, options);
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || fallbackMessage);
      }
      await refreshAll();
      return payload;
    } catch (err) {
      notify(err instanceof Error ? err.message : fallbackMessage);
      return null;
    }
  };

  const handleStart = async (assessment: OnsiteAssessment) => {
    const isTakehome = assessment.mode === "takehome";
    const ok = await confirmDialog({
      title: isTakehome ? `Publikasikan take-home "${assessment.title}"?` : `Mulai "${assessment.title}" sekarang?`,
      message: isTakehome
        ? `Mahasiswa dapat mulai kapan saja sebelum deadline ${formatOnsiteDateTime(assessment.endsAt)}. Tiap percobaan mendapat timer ${assessment.durationMinutes} menit (dipotong deadline).`
        : `Timer ${assessment.durationMinutes} menit langsung berjalan untuk semua mahasiswa.`,
      confirmLabel: isTakehome ? "Publikasikan" : "Mulai",
    });
    if (!ok) return;
    await runAction(
      `/api/onsite/${assessment.id}/start`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
      "Gagal memulai asesmen."
    );
  };

  const handleExtend = async (assessment: OnsiteAssessment) => {
    const raw = await promptDialog({
      title: `Tambah waktu "${assessment.title}"`,
      message: "Waktu tambahan berlaku untuk asesmen ini.",
      confirmLabel: "Tambah waktu",
      input: { label: "Tambahan waktu (menit)", type: "number", defaultValue: "10", min: 1, max: 600, required: true },
    });
    if (raw === null) return;
    const extraMinutes = Number(raw);
    await runAction(
      `/api/onsite/${assessment.id}/extend`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extraMinutes }),
      },
      "Gagal menambah waktu asesmen."
    );
  };

  const handleClose = async (assessment: OnsiteAssessment) => {
    const ok = await confirmDialog({
      title: `Tutup "${assessment.title}"?`,
      message: "Semua jawaban yang masih dikerjakan akan dikumpulkan otomatis dan tidak bisa diubah lagi.",
      confirmLabel: "Tutup asesmen",
      danger: true,
    });
    if (!ok) return;
    await runAction(
      `/api/onsite/${assessment.id}/close`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
      "Gagal menutup asesmen."
    );
  };

  const handleDelete = async (assessment: OnsiteAssessment) => {
    const label = assessment.status === "DRAFT" ? "draft asesmen" : "asesmen";
    const totalAttempts = assessment.stats?.totalAttempts ?? 0;
    const ok = await confirmDialog({
      title: `Hapus ${label} "${assessment.title}"?`,
      message:
        totalAttempts > 0
          ? `Dihapus permanen beserta ${totalAttempts} percobaan, jawaban, dan nilainya. Tindakan ini tidak dapat dibatalkan.`
          : "Dihapus permanen.",
      confirmLabel: "Hapus",
      danger: true,
    });
    if (!ok) return;
    const result = await runAction(
      `/api/onsite/${assessment.id}`,
      { method: "DELETE" },
      "Gagal menghapus asesmen."
    );
    if (result && selectedAssessmentId === assessment.id) {
      setSelectedAssessmentId("");
      setAttempts([]);
    }
  };

  const handleRegenerateCode = async (assessment: OnsiteAssessment) => {
    const ok = await confirmDialog({
      title: `Acak ulang kode "${assessment.title}"?`,
      message: "Kode lama tidak berlaku lagi.",
      confirmLabel: "Acak kode",
      danger: true,
    });
    if (!ok) return;
    await runAction(
      `/api/onsite/${assessment.id}/regenerate-code`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
      "Gagal mengacak ulang kode."
    );
  };

  const handleResetAttempt = async (assessment: OnsiteAssessment, attempt: OnsiteAttempt) => {
    const ok = await confirmDialog({
      title: `Reset percobaan ${attempt.studentName} (${attempt.studentNim})?`,
      message: `Jawaban dan event integritas akan dihapus; ${
        assessment.mode === "takehome" ? "timer percobaan dimulai ulang (dibatasi deadline)" : "timer asesmen tetap berjalan"
      }.`,
      confirmLabel: "Reset percobaan",
      danger: true,
    });
    if (!ok) return;
    await runAction(
      `/api/onsite/${assessment.id}/attempts/${attempt.id}/reset`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
      "Gagal me-reset percobaan."
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono font-bold">
              {prodiConfig.name.toUpperCase()}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold uppercase">
              {currentUser.role}: {currentUser.name}
            </span>
          </div>
          <h2 className="font-display font-extrabold text-xl text-slate-900 mt-1">
            Dashboard Asesmen Onsite
          </h2>
          <p className="text-xs text-slate-500">
            Mode onsite live bersama & take-home berdeadline, livecode editor, dan penilaian manual per soal.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void fetchAssessments()}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowsClockwise size={15} weight="bold" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingAssessment(null);
              setIsFormOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={16} weight="bold" />
            <span>Asesmen Baru</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-mono font-bold uppercase text-slate-600 mr-1">
          Filter Kelas:
        </span>
        <button
          type="button"
          onClick={() => setSelectedClass("ALL")}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
            selectedClass === "ALL"
              ? "bg-[#8a0b26] text-white border-[#8a0b26]"
              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
          }`}
        >
          Semua Kelas
        </button>
        {userAuthorizedClasses.map((cls) => (
          <button
            key={cls}
            type="button"
            onClick={() => setSelectedClass(cls)}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border cursor-pointer ${
              selectedClass === cls
                ? "bg-[#8a0b26] text-white border-[#8a0b26]"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            {cls}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <WarningCircle size={18} weight="fill" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isLoading && assessments.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
          Memuat asesmen onsite...
        </div>
      ) : filteredAssessments.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">Belum ada asesmen onsite.</p>
          <p className="text-xs text-slate-500">
            Klik &ldquo;Asesmen Baru&rdquo; untuk membuat draft beserta soalnya.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAssessments.map((assessment) => {
            const remaining = remainingFor(assessment);
            const locallyExpired =
              assessment.status === "LIVE" &&
              (assessment.isExpired || (assessment.endsAt ? remaining <= 0 : false));
            const isSelected = selectedAssessmentId === assessment.id;
            const hasAttempts = (assessment.stats?.totalAttempts ?? 0) > 0;
            return (
              <div
                key={assessment.id}
                className={`bg-white border rounded-2xl p-5 shadow-xs space-y-4 ${
                  isSelected ? "border-[#8a0b26] ring-1 ring-[#8a0b26]/15" : "border-slate-200"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                          assessment.status === "DRAFT"
                            ? "bg-slate-100 border-slate-200 text-slate-600"
                            : assessment.status === "LIVE" && !locallyExpired
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : locallyExpired
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-slate-800 border-slate-800 text-white"
                        }`}
                      >
                        {assessment.status === "LIVE" && locallyExpired
                          ? assessment.mode === "takehome"
                            ? "Deadline Lewat"
                            : "Waktu Habis"
                          : ONSITE_STATUS_LABELS[assessment.status] || assessment.status}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                          assessment.mode === "takehome"
                            ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                            : "bg-sky-50 border-sky-200 text-sky-700"
                        }`}
                      >
                        {ONSITE_MODE_LABELS[assessment.mode] || ONSITE_MODE_LABELS.onsite}
                      </span>
                      <h3 className="font-display font-extrabold text-base text-slate-900">
                        {assessment.title}
                      </h3>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500">
                      Kelas: {assessment.targetClasses.join(", ")} ·{" "}
                      {assessment.mode === "takehome"
                        ? `Durasi ${assessment.durationMinutes} menit · Deadline ${
                            assessment.endsAt ? formatOnsiteDateTime(assessment.endsAt) : "-"
                          }`
                        : `Durasi ${assessment.durationMinutes} menit`}{" "}
                      · {assessment.questions.length} soal
                    </p>
                    {assessment.instructions && (
                      <p className="text-xs text-slate-600 line-clamp-2 whitespace-pre-line">
                        {assessment.instructions}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {assessment.status === "DRAFT" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssessment(assessment);
                            setIsFormOpen(true);
                          }}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <PencilSimple size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRegenerateCode(assessment)}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Key size={14} />
                          <span>Acak Kode</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(assessment)}
                          className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash size={14} />
                          <span>Hapus</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStart(assessment)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play size={14} weight="fill" />
                          <span>
                            {assessment.mode === "takehome" ? "Publikasikan" : "Mulai"}
                          </span>
                        </button>
                      </>
                    )}
                    {assessment.status === "LIVE" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssessment(assessment);
                            setIsFormOpen(true);
                          }}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <PencilSimple size={14} />
                          <span>Edit</span>
                        </button>
                        {!locallyExpired && (
                          <button
                            type="button"
                            onClick={() => void handleExtend(assessment)}
                            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Timer size={14} />
                            <span>
                              {assessment.mode === "takehome" ? "Perpanjang" : "+ Waktu"}
                            </span>
                          </button>
                        )}
                        {!hasAttempts && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(assessment)}
                            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash size={14} />
                            <span>Hapus</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleClose(assessment)}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Stop size={14} weight="fill" />
                          <span>Tutup</span>
                        </button>
                      </>
                    )}
                    {assessment.status === "CLOSED" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssessment(assessment);
                            setIsFormOpen(true);
                          }}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <PencilSimple size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(assessment)}
                          className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash size={14} />
                          <span>Hapus</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                      Kode Asesmen
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono font-extrabold text-lg tracking-[0.18em] text-[#8a0b26]">
                        {assessment.joinCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(assessment.joinCode);
                        }}
                        className="text-[10px] font-mono text-slate-500 hover:text-slate-800 underline cursor-pointer"
                      >
                        salin
                      </button>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                      {assessment.mode === "takehome" ? "Deadline" : "Timer"}
                    </p>
                    <p className="mt-1 font-mono font-extrabold text-base text-slate-900 flex items-center gap-1.5">
                      <Clock size={15} />
                      {assessment.status === "LIVE"
                        ? locallyExpired
                          ? "Habis"
                          : formatCountdown(remaining)
                        : assessment.endsAt
                        ? formatOnsiteDateTime(assessment.endsAt)
                        : `${assessment.durationMinutes} menit`}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                      Percobaan
                    </p>
                    <p className="mt-1 font-mono font-extrabold text-base text-slate-900 flex items-center gap-1.5">
                      <Users size={15} />
                      {assessment.stats?.totalAttempts ?? 0}
                      <span className="text-[10px] font-normal text-slate-500">
                        ({assessment.stats?.inProgress ?? 0} aktif,{" "}
                        {assessment.stats?.submitted ?? 0} review,{" "}
                        {assessment.stats?.validated ?? 0} valid)
                      </span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                      Aksi Percobaan
                    </p>
                    <button
                      type="button"
                      onClick={() => selectAssessment(assessment.id)}
                      disabled={assessment.status === "DRAFT"}
                      className="mt-1 text-xs font-bold text-[#8a0b26] hover:underline disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isSelected ? "Tutup Daftar Percobaan" : "Lihat Percobaan"}
                    </button>
                  </div>
                </div>

                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900">
                    Lihat {assessment.questions.length} soal
                  </summary>
                  <div className="mt-2 space-y-2">
                    {assessment.questions.map((q, idx) => (
                      <div
                        key={q.id || idx}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            #{idx + 1} · {q.language} · {q.points} poin
                          </span>
                        </div>
                        <OnsitePrompt
                          prompt={q.prompt}
                          format={q.promptFormat}
                          className="text-xs text-slate-800 line-clamp-3"
                        />
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      )}

      {selectedAssessment && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display font-extrabold text-base text-slate-900">
                Percobaan: {selectedAssessment.title}
              </h3>
              <p className="text-xs text-slate-500">
                Kode {selectedAssessment.joinCode} ·{" "}
                {selectedAssessment.status === "LIVE"
                  ? "Asesmen live"
                  : ONSITE_STATUS_LABELS[selectedAssessment.status]}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAttempts(selectedAssessment.id)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer w-fit"
            >
              <ArrowsClockwise size={13} weight="bold" />
              <span>Muat Ulang</span>
            </button>
          </div>

          {attemptsError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {attemptsError}
            </div>
          )}

          {attemptsLoading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Memuat percobaan mahasiswa...
            </div>
          ) : attempts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Belum ada mahasiswa yang memulai asesmen ini.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-mono text-[11px] border-b border-slate-200">
                    <th className="py-3 px-4">NIM</th>
                    <th className="py-3 px-4">NAMA</th>
                    <th className="py-3 px-4">STATUS</th>
                    <th className="py-3 px-4">SUBMIT</th>
                    <th className="py-3 px-4">EVENT INTEGRITAS</th>
                    <th className="py-3 px-4">NILAI AKHIR</th>
                    <th className="py-3 px-4 text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attempts.map((attempt) => {
                    const live =
                      selectedAssessment.status === "LIVE" &&
                      remainingFor(selectedAssessment) > 0;
                    const hasSuspiciousIntegrity =
                      attempt.integrityEvents.some(isSuspiciousIntegrityEvent);
                    return (
                      <tr key={attempt.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                          {attempt.studentNim}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{attempt.studentName}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {attempt.studentClass}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                              attempt.status === "VALIDATED"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                : attempt.status === "SUBMITTED"
                                ? "bg-amber-50 border-amber-200 text-amber-800"
                                : "bg-blue-50 border-blue-200 text-blue-700"
                            }`}
                          >
                            {ATTEMPT_STATUS_LABELS[attempt.status] || attempt.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                          {formatOnsiteDateTime(attempt.submittedAt)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px]">
                          {attempt.integrityEvents.length > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                              {attempt.integrityEvents.length} event
                              {hasSuspiciousIntegrity ? " · perlu ditinjau" : ""}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-extrabold text-slate-900">
                          {attempt.finalScore !== null && attempt.finalScore !== undefined ? (
                            attempt.finalScore
                          ) : (
                            <span className="text-slate-400 font-normal">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {attempt.status === "IN_PROGRESS" && live && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleResetAttempt(selectedAssessment, attempt)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                            {attempt.status !== "IN_PROGRESS" && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewTarget({
                                    assessmentId: selectedAssessment.id,
                                    attempt,
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                              >
                                {attempt.status === "VALIDATED" ? (
                                  <>
                                    <CheckCircle size={13} weight="fill" />
                                    <span>Edit Nilai</span>
                                  </>
                                ) : (
                                  <span>Review & Validasi</span>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <OnsiteAssessmentModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAssessment(null);
        }}
        assessment={editingAssessment}
        currentProdi={currentProdi}
        availableClasses={userAuthorizedClasses}
        onSaved={() => void fetchAssessments()}
      />

      <OnsiteReviewModal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        assessmentId={reviewTarget?.assessmentId || ""}
        attemptSummary={reviewTarget?.attempt || null}
        onSaved={() => {
          void fetchAssessments();
          if (reviewTarget?.assessmentId) {
            void loadAttempts(reviewTarget.assessmentId, true);
          }
        }}
      />
    </div>
  );
}
