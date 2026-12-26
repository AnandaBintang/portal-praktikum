import { PRODI_CONFIGS } from "../types/prodi";
import React, { useState, useEffect } from "react";
import { Modal } from "./Modal";
import {
  X,
  FilePdf,
  FileArchive,
  FloppyDisk,
  ArrowSquareOut,
  User,
  Robot,
} from "@phosphor-icons/react";

export interface RubricScores {
  strukturLaporan: number;
  tugasGuided: number;
  tugasUnguided: number;
  analisisPemahaman: number;
  kreativitasInisiatif: number;
}

export interface SubmissionItem {
  id: string;
  assignmentId: string;
  studentNim: string;
  studentName: string;
  studentClass: string;
  submittedAt: string;
  fileName: string;
  filePath: string;
  fileSize: string;
  isLate: boolean;
  daysLate: number;
  penaltyPoints: number;
  rawScore?: number;
  draftScore?: number;
  rubricScores?: RubricScores;
  aiStatus?: "QUEUED" | "GRADING" | "DONE" | "FAILED" | "MANUAL";
  aiError?: string;
  finalScore?: number | null;
  feedback?: string;
  status: string;
  isValidated?: boolean;
  gradedAt?: string;
  gradedBy?: string;
  extractedSnippet?: string;
  isAiIndicated?: boolean;
  aiIndicatedReason?: string;
  quizRank?: number;
  quizBonus?: number;
  quizBonusBy?: string;
  quizBonusAt?: string;
  groupId?: string;
  groupMembers?: { nim: string; name: string }[];
  isGroupLeader?: boolean;
  resubmissionCount?: number;
  lateOverrideBy?: string;
  lateOverrideAt?: string;
  lateOverrideNote?: string;
  resubmitUnlockedBy?: string;
  resubmitUnlockedAt?: string;
}

interface GradingModalProps {
  isOpen: boolean;
  onClose: () => void;
  submission: SubmissionItem | null;
  onSaveGrade: (
    submissionId: string,
    finalScore: number,
    feedback: string,
    isAiIndicated?: boolean,
    aiIndicatedReason?: string,
    rubricScores?: RubricScores
  ) => Promise<void>;
  isBisnisDigital?: boolean;
}

export const GradingModal: React.FC<GradingModalProps> = ({
  isOpen,
  onClose,
  submission,
  onSaveGrade,
  isBisnisDigital = false,
}) => {
  if (!isOpen || !submission) return null;

  const isBd =
    isBisnisDigital ||
    Boolean(submission.rubricScores) ||
    PRODI_CONFIGS["bisnis-digital"].classes.includes(submission.studentClass);

  const getInitialScore = (sub: SubmissionItem) => {
    if (sub.isValidated && sub.finalScore !== null && sub.finalScore !== undefined) {
      return sub.finalScore;
    }
    // 0 = belum ada nilai (draf sistem tidak pernah di bawah 2); pengajar wajib mengisi dulu.
    return sub.draftScore ?? sub.rawScore ?? 0;
  };

  const [score, setScore] = useState<number>(() => getInitialScore(submission));
  const [feedback, setFeedback] = useState<string>(submission.feedback ?? "");
  const [isAiIndicated, setIsAiIndicated] = useState<boolean>(submission.isAiIndicated ?? false);
  const [aiIndicatedReason, setAiIndicatedReason] = useState<string>(submission.aiIndicatedReason ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const [rubricScores, setRubricScores] = useState<RubricScores>(() => ({
    strukturLaporan: submission.rubricScores?.strukturLaporan ?? 75,
    tugasGuided: submission.rubricScores?.tugasGuided ?? 75,
    tugasUnguided: submission.rubricScores?.tugasUnguided ?? 75,
    analisisPemahaman: submission.rubricScores?.analisisPemahaman ?? 75,
    kreativitasInisiatif: submission.rubricScores?.kreativitasInisiatif ?? 75,
  }));

  useEffect(() => {
    setScore(getInitialScore(submission));
    setFeedback(submission.feedback ?? "");
    setIsAiIndicated(submission.isAiIndicated ?? false);
    setAiIndicatedReason(submission.aiIndicatedReason ?? "");
    setRubricScores({
      strukturLaporan: submission.rubricScores?.strukturLaporan ?? 75,
      tugasGuided: submission.rubricScores?.tugasGuided ?? 75,
      tugasUnguided: submission.rubricScores?.tugasUnguided ?? 75,
      analisisPemahaman: submission.rubricScores?.analisisPemahaman ?? 75,
      kreativitasInisiatif: submission.rubricScores?.kreativitasInisiatif ?? 75,
    });
  }, [submission]);

  const computeRubricRaw = (r: RubricScores) => {
    const total =
      r.strukturLaporan * 0.1 +
      r.tugasGuided * 0.3 +
      r.tugasUnguided * 0.3 +
      r.analisisPemahaman * 0.2 +
      r.kreativitasInisiatif * 0.1;
    return Math.round(total * 10) / 10;
  };

  const isFreeLaprakQuiz =
    Boolean(submission.quizRank) && Number(submission.quizBonus) === 0;

  const handleRubricChange = (key: keyof RubricScores, value: number) => {
    if (isFreeLaprakQuiz) return;
    const val = Math.max(0, Math.min(100, isNaN(value) ? 0 : value));
    const next = { ...rubricScores, [key]: val };
    setRubricScores(next);
    const raw = computeRubricRaw(next);
    const pen = submission.penaltyPoints || 0;
    const finalCalc = Math.max(2, Math.min(100, Math.round(raw - pen)));
    setScore(finalCalc);
  };

  const getClassification = (sc: number) => {
    if (sc >= 86)
      return { label: "Sangat Baik", grade: "A", bg: "bg-emerald-50 text-emerald-800 border-emerald-200" };
    if (sc >= 71)
      return { label: "Baik", grade: "B", bg: "bg-blue-50 text-blue-800 border-blue-200" };
    if (sc >= 60)
      return { label: "Cukup", grade: "C", bg: "bg-amber-50 text-amber-800 border-amber-200" };
    return { label: "Kurang (Wajib Remidi)", grade: "E", bg: "bg-rose-50 text-rose-800 border-rose-200" };
  };

  const getIfClassification = (sc: number) => {
    if (sc >= 90) {
      return {
        tier: "90-100",
        label: "Lengkap & Benar",
        desc: "Lengkap, terstruktur, jawaban benar, punya pemahaman flow",
        bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
        isRemidi: false,
      };
    }
    if (sc >= 80) {
      return {
        tier: "80-89",
        label: "Kurang Lengkap, Terstruktur",
        desc: "Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow",
        bg: "bg-blue-50 text-blue-800 border-blue-200",
        isRemidi: false,
      };
    }
    if (sc >= 65) {
      return {
        tier: "65-79",
        label: "Kurang Lengkap, Ada Pemahaman Flow",
        desc: "Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow",
        bg: "bg-amber-50 text-amber-800 border-amber-200",
        isRemidi: false,
      };
    }
    return {
      tier: "<65",
      label: "Kurang (Wajib Remidi)",
      desc: "Jawaban salah, tidak lengkap, tidak ada pemahaman flow",
      bg: "bg-rose-50 text-rose-800 border-rose-200",
      isRemidi: true,
    };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveGrade(
        submission.id,
        Number(score),
        feedback,
        isAiIndicated,
        aiIndicatedReason,
        isBd ? rubricScores : undefined
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const formattedDate = new Date(submission.submittedAt).toLocaleString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Modal onClose={onClose} label="Penilaian laporan" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X size={20} />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4 pr-8">
          <div className="w-10 h-10 rounded-2xl bg-[#fdf2f4] text-[#8a0b26] flex items-center justify-center shrink-0">
            <User size={22} weight="duotone" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display font-extrabold text-lg text-slate-900 truncate">
                {submission.studentName}
              </h3>
              {submission.isValidated ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-mono font-bold">
                  SUDAH DIVALIDASI
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 text-[10px] font-mono font-bold">
                  MENUNGGU REVIEW & VALIDASI
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-slate-500">
              {submission.studentNim} - {submission.studentClass}
            </p>
          </div>
        </div>

        {/* Submission Info Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Waktu Submit</span>
            <span className="text-slate-800 font-medium">{formattedDate} WIB</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Status Deadline</span>
            {submission.isLate ? (
              <span className="text-rose-600 font-bold font-mono">
                Terlambat {submission.daysLate} Hari (-{submission.penaltyPoints} Poin)
              </span>
            ) : (
              <span className="text-emerald-600 font-bold font-mono">Tepat Waktu (0 Penalti)</span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Berkas Pengumpulan</span>
            <a
              href={submission.filePath}
              target="_blank"
              rel="noreferrer"
              className="text-[#8a0b26] hover:underline flex items-center gap-1 truncate font-mono text-[11px]"
            >
              {submission.fileName.toLowerCase().endsWith(".zip") ? <FileArchive size={14} className="text-amber-700 shrink-0" weight="fill" /> : <FilePdf size={14} className="shrink-0 text-rose-600" weight="fill" />}
              <span className="truncate">{submission.fileName}</span>
              <ArrowSquareOut size={12} className="shrink-0" />
            </a>
          </div>
        </div>

        {/* Rubrik Penilaian 2026 for Bisnis Digital */}
        {isBd && (
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
              <div>
                <span className="text-[10px] font-bold font-mono text-[#8a0b26] tracking-wider uppercase block">
                  Panduan Rubrik Penilaian 2026 (Sistem Basis Data)
                </span>
                <span className="text-[11px] text-slate-500">
                  Formula: (Struktur 10%) + (Guided 30%) + (Unguided 30%) + (Analisis 20%) + (Kreativitas 10%)
                </span>
              </div>
              <div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold font-mono border ${getClassification(score).bg}`}>
                  {getClassification(score).label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Struktur Laporan */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">1. Struktur Laporan</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">10%</span>
                </div>
                <p className="text-[10px] text-slate-500">Kerapian, format panduan, kejelasan, minim typo.</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rubricScores.strukturLaporan}
                    onChange={(e) => handleRubricChange("strukturLaporan", Number(e.target.value))}
                    className="w-full accent-[#8a0b26] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rubricScores.strukturLaporan}
                    onChange={(e) => handleRubricChange("strukturLaporan", Number(e.target.value))}
                    className="w-14 px-2 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-[#8a0b26]"
                  />
                </div>
              </div>

              {/* 2. Tugas Guided */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">2. Tugas Guided</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">30%</span>
                </div>
                <p className="text-[10px] text-slate-500">Penyelesaian langkah guided sesuai instruksi tugas.</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rubricScores.tugasGuided}
                    onChange={(e) => handleRubricChange("tugasGuided", Number(e.target.value))}
                    className="w-full accent-[#8a0b26] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rubricScores.tugasGuided}
                    onChange={(e) => handleRubricChange("tugasGuided", Number(e.target.value))}
                    className="w-14 px-2 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-[#8a0b26]"
                  />
                </div>
              </div>

              {/* 3. Tugas Unguided */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">3. Tugas Unguided</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">30%</span>
                </div>
                <p className="text-[10px] text-slate-500">Hasil penyelesaian tugas unguided sesuai instruksi.</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rubricScores.tugasUnguided}
                    onChange={(e) => handleRubricChange("tugasUnguided", Number(e.target.value))}
                    className="w-full accent-[#8a0b26] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rubricScores.tugasUnguided}
                    onChange={(e) => handleRubricChange("tugasUnguided", Number(e.target.value))}
                    className="w-14 px-2 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-[#8a0b26]"
                  />
                </div>
              </div>

              {/* 4. Analisis & Pemahaman */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">4. Analisis & Pemahaman</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">20%</span>
                </div>
                <p className="text-[10px] text-slate-500">Kedalaman konsep teori dan kaitan teori ke praktik.</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rubricScores.analisisPemahaman}
                    onChange={(e) => handleRubricChange("analisisPemahaman", Number(e.target.value))}
                    className="w-full accent-[#8a0b26] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rubricScores.analisisPemahaman}
                    onChange={(e) => handleRubricChange("analisisPemahaman", Number(e.target.value))}
                    className="w-14 px-2 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-[#8a0b26]"
                  />
                </div>
              </div>

              {/* 5. Kreativitas & Inisiatif */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs sm:col-span-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">5. Kreativitas & Inisiatif</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">10%</span>
                </div>
                <p className="text-[10px] text-slate-500">Solusi inovatif, eksplorasi fitur, dan pendekatan orisinal di luar instruksi dasar.</p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={rubricScores.kreativitasInisiatif}
                    onChange={(e) => handleRubricChange("kreativitasInisiatif", Number(e.target.value))}
                    className="w-full accent-[#8a0b26] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rubricScores.kreativitasInisiatif}
                    onChange={(e) => handleRubricChange("kreativitasInisiatif", Number(e.target.value))}
                    className="w-14 px-2 py-1 text-center font-mono font-bold text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-[#8a0b26]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Rubrik Penilaian S1 Informatika (Alpro 1 - Golang) */}
        {!isBd && (
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
              <div>
                <span className="text-[10px] font-bold font-mono text-[#8a0b26] tracking-wider uppercase block">
                  Panduan Rubrik Penilaian S1 Informatika (Alpro 1 - Golang)
                </span>
                <span className="text-xs text-slate-500">
                  Evaluasi kelengkapan berkas, struktur kode, kebenaran jawaban, dan pemahaman flow program
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold font-mono border ${getIfClassification(score).bg}`}>
                  {getIfClassification(score).tier}: {getIfClassification(score).label} ({score})
                </span>
              </div>
            </div>

            {/* 4 Tier Cards with Quick Preset Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Tier 1: 90 - 100 */}
              <button
                type="button"
                disabled={isFreeLaprakQuiz}
                onClick={() => setScore(95)}
                className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
                  score >= 90
                    ? "bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-400"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800 font-mono">90 - 100</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    Lengkap & Benar
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Lengkap, terstruktur, jawaban benar, punya pemahaman flow.
                </p>
              </button>

              {/* Tier 2: 80 - 89 */}
              <button
                type="button"
                disabled={isFreeLaprakQuiz}
                onClick={() => setScore(85)}
                className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
                  score >= 80 && score < 90
                    ? "bg-blue-50/70 border-blue-300 ring-1 ring-blue-400"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-800 font-mono">80 - 89</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                    Kurang Lengkap, Terstruktur
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Kurang lengkap, terstruktur, jawaban benar atau hampir benar, punya pemahaman flow.
                </p>
              </button>

              {/* Tier 3: 65 - 79 */}
              <button
                type="button"
                disabled={isFreeLaprakQuiz}
                onClick={() => setScore(75)}
                className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
                  score >= 65 && score < 80
                    ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-400"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-800 font-mono">65 - 79</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                    Ada Pemahaman Flow
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Kurang lengkap, tidak terstruktur, jawaban salah, punya pemahaman flow.
                </p>
              </button>

              {/* Tier 4: < 65 */}
              <button
                type="button"
                disabled={isFreeLaprakQuiz}
                onClick={() => setScore(50)}
                className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
                  score < 65
                    ? "bg-rose-50/70 border-rose-300 ring-1 ring-rose-400"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-800 font-mono">&lt; 65</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-mono">
                    Wajib Remidi
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Jawaban salah, tidak lengkap, tidak ada pemahaman flow.
                </p>
              </button>
            </div>

            {/* Rubric Criteria Checklist Reference */}
            <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono text-slate-500">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="font-bold text-slate-700 block">1. Kelengkapan</span>
                <span>Code, screenshot, narasi</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="font-bold text-slate-700 block">2. Struktur</span>
                <span>Indentasi & kerapian</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="font-bold text-slate-700 block">3. Jawaban</span>
                <span>Output & logika benar</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="font-bold text-slate-700 block">4. Pemahaman Flow</span>
                <span>Alur eksekusi jelas</span>
              </div>
            </div>
          </div>
        )}

        {/* System Recommendation Box */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-slate-800 text-xs font-bold font-mono">
              <Robot size={18} weight="duotone" className="text-[#8a0b26]" />
              <span>DRAF REKOMENDASI SISTEM</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500">
              {submission.isValidated
                ? `Tervalidasi: ${submission.gradedBy || "Pengajar"}`
                : "Draf Otomatis (Wajib Direviu Pengajar)"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div>
              <span className="text-[10px] font-mono text-slate-500 block">
                {isBd ? "Skor Rubrik Draf" : "Skor Kualitas Draf"}
              </span>
              <span className="text-lg font-bold text-slate-900 font-mono">{submission.rawScore ?? "-"}</span>
              <span className="text-[10px] text-slate-500 block">Skor Riil (0-100)</span>
            </div>

            <div>
              <span className="text-[10px] font-mono text-slate-500 block">Penalti Terlambat</span>
              <span className="text-lg font-bold text-rose-600 font-mono">
                {submission.penaltyPoints > 0 ? `-${submission.penaltyPoints}` : "0"}
              </span>
              <span className="text-[10px] text-slate-500 block">-5/hari (Floor 2)</span>
            </div>

            <div>
              <span className="text-[10px] font-mono text-slate-500 block">Usulan Draf Nilai</span>
              <span className="text-xl font-extrabold text-[#8a0b26] font-mono">
                {submission.draftScore ?? submission.rawScore ?? "-"}
              </span>
              <span className="text-[10px] text-slate-500 block font-medium">Bahan Asistensi</span>
            </div>
          </div>

          {submission.aiError && (
            <p role="status" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Belum dinilai otomatis: {submission.aiError}
            </p>
          )}

          {/* AI Indicated Banner */}
          {submission.isAiIndicated && (
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white font-mono font-bold text-[10px] tracking-wide">
                  AI INDICATED
                </span>
                <span className="font-semibold text-xs text-purple-900">
                  Laporan / Kode Terindikasi Dibuat Menggunakan AI
                </span>
              </div>
              {submission.aiIndicatedReason && (
                <p className="text-[11px] text-purple-700 font-mono pl-1">
                  Indikasi: {submission.aiIndicatedReason}
                </p>
              )}
            </div>
          )}

          {/* Quiz Bonus Banner */}
          {submission.quizRank ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-mono font-bold text-[10px] tracking-wide">
                  QUIZ RANK {submission.quizRank}
                </span>
                <span className="font-semibold text-xs text-amber-900">
                  {Number(submission.quizBonus) === 0
                    ? "Bebas Laprak, nilai dikunci 100"
                    : `Bonus +${submission.quizBonus} dari nilai akhir (maks 100)`}
                </span>
              </div>
              <p className="text-[11px] text-amber-800 font-mono pl-1">
                Tervalidasi otomatis oleh {submission.quizBonusBy || "Pengajar"}. Nilai tersimpan
                akan dihitung ulang dengan bonus ini.
              </p>
            </div>
          ) : null}

          {/* Group Banner */}
          {submission.groupId && submission.groupMembers && submission.groupMembers.length > 0 ? (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-300 text-sky-950 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white font-mono font-bold text-[10px] tracking-wide">
                  TUGAS KELOMPOK
                </span>
                <span className="font-semibold text-xs text-sky-900">
                  Nilai yang disimpan berlaku untuk {submission.groupMembers.length} anggota
                </span>
              </div>
              <div className="pl-1 space-y-0.5">
                {submission.groupMembers.map((m) => (
                  <p key={m.nim} className="text-[11px] text-sky-800 font-mono">
                    {m.nim} - {m.name}{m.nim === submission.studentNim ? " (ketua, pengupload)" : ""}
                  </p>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <span className="text-[11px] font-bold text-slate-700 block mb-1">Catatan Analisis AI:</span>
            <p className="text-xs text-slate-700 bg-white p-3 rounded-xl border border-rose-100 leading-relaxed">
              {submission.feedback || "Tidak ada catatan evaluasi otomatis."}
            </p>
          </div>
        </div>

        {/* Asprak Manual Override Form */}
        <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs text-slate-900 uppercase font-mono tracking-wider">
              Verifikasi & Override Nilai Manual (Asprak)
            </h4>
            <span className="text-[11px] text-slate-500">Rentang 0 - 100</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                NILAI AKHIR *
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.1}
                required
                value={score}
                disabled={isFreeLaprakQuiz}
                title={isFreeLaprakQuiz ? "Bebas laprak, nilai dikunci 100" : undefined}
                onChange={(e) => setScore(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-base font-extrabold font-mono text-slate-900 text-center outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] disabled:opacity-60"
              />
              {isFreeLaprakQuiz && (
                <p className="text-[10px] text-amber-700 font-semibold">
                  Dikunci 100 (Quiz Rank {submission.quizRank} - Bebas Laprak)
                </p>
              )}
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                CATATAN REVIEW ASPRAK / FEEDBACK UNTUK REKAP
              </label>
              <textarea
                rows={2}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Tuliskan catatan perbaikan atau konfirmasi nilai..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] resize-none"
              />
            </div>
          </div>

          {/* AI Indicated Toggle for Asprak */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isAiIndicated}
                onChange={(e) => setIsAiIndicated(e.target.checked)}
                className="rounded border-slate-300 text-[#8a0b26] focus:ring-[#8a0b26] cursor-pointer"
              />
              <span className="text-xs font-semibold text-slate-800">
                Beri Label Status &ldquo;AI Indicated&rdquo;
              </span>
            </label>
            {isAiIndicated && (
              <input
                type="text"
                placeholder="Alasan / catatan indikasi AI (opsional)"
                value={aiIndicatedReason}
                onChange={(e) => setAiIndicatedReason(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-[#8a0b26] sm:w-72"
              />
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || score === 0}
              className="px-6 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{isSaving ? "Memvalidasi..." : "Simpan & Validasi Nilai Resmi"}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
