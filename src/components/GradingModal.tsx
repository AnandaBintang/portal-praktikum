import React, { useState, useEffect } from "react";
import {
  X,
  FilePdf,
  Sparkle,
  CheckCircle,
  WarningCircle,
  Clock,
  FloppyDisk,
  ArrowSquareOut,
  User,
  Robot,
} from "@phosphor-icons/react";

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
  finalScore?: number;
  feedback?: string;
  status: string;
  gradedAt?: string;
  gradedBy?: string;
  extractedSnippet?: string;
}

interface GradingModalProps {
  isOpen: boolean;
  onClose: () => void;
  submission: SubmissionItem | null;
  onSaveGrade: (submissionId: string, finalScore: number, feedback: string) => Promise<void>;
}

export const GradingModal: React.FC<GradingModalProps> = ({
  isOpen,
  onClose,
  submission,
  onSaveGrade,
}) => {
  if (!isOpen || !submission) return null;

  const [score, setScore] = useState<number>(submission.finalScore ?? 80);
  const [feedback, setFeedback] = useState<string>(submission.feedback ?? "");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setScore(submission.finalScore ?? 80);
    setFeedback(submission.feedback ?? "");
  }, [submission]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveGrade(submission.id, Number(score), feedback);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-[#0f172a] border border-[#334155] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#1e293b]"
        >
          <X size={20} />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-[#1e293b] pb-4">
          <div className="w-10 h-10 rounded-2xl bg-[#0284c7]/10 text-[#38bdf8] flex items-center justify-center">
            <User size={22} weight="duotone" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-lg text-white">
              {submission.studentName}
            </h3>
            <p className="text-xs font-mono text-slate-400">
              {submission.studentNim} · {submission.studentClass}
            </p>
          </div>
        </div>

        {/* Submission Info Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#090d16] border border-[#1e293b] space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Waktu Submit</span>
            <span className="text-slate-200 font-medium">{formattedDate} WIB</span>
          </div>

          <div className="p-3 rounded-xl bg-[#090d16] border border-[#1e293b] space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Status Deadline</span>
            {submission.isLate ? (
              <span className="text-rose-400 font-bold font-mono">
                Terlambat {submission.daysLate} Hari (-{submission.penaltyPoints} Poin)
              </span>
            ) : (
              <span className="text-emerald-400 font-bold font-mono">Tepat Waktu (0 Penalti)</span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-[#090d16] border border-[#1e293b] space-y-1">
            <span className="text-[10px] text-slate-500 font-mono uppercase block">Berkas Laporan PDF</span>
            <a
              href={submission.filePath}
              target="_blank"
              rel="noreferrer"
              className="text-[#38bdf8] hover:underline flex items-center gap-1 truncate font-mono text-[11px]"
            >
              <FilePdf size={14} className="shrink-0 text-rose-400" weight="fill" />
              <span className="truncate">{submission.fileName}</span>
              <ArrowSquareOut size={12} className="shrink-0" />
            </a>
          </div>
        </div>

        {/* AI Auto-Grading Recommendation Box */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-[#0c1626] to-[#0f1d33] border border-[#0284c7]/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#38bdf8] text-xs font-bold font-mono">
              <Robot size={18} weight="duotone" />
              <span>REKOMENDASI PENILAIAN AI (9ROUTER)</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              Evaluator: {submission.gradedBy || "AI Engine"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center bg-[#090d16]/70 p-3 rounded-xl border border-[#1e293b]">
            <div>
              <span className="text-[10px] font-mono text-slate-400 block">Skor Kualitas Kode</span>
              <span className="text-lg font-bold text-white font-mono">{submission.rawScore ?? 80}</span>
              <span className="text-[10px] text-slate-500 block">Dasar (80-100)</span>
            </div>

            <div>
              <span className="text-[10px] font-mono text-slate-400 block">Penalti Terlambat</span>
              <span className="text-lg font-bold text-rose-400 font-mono">
                {submission.penaltyPoints > 0 ? `-${submission.penaltyPoints}` : "0"}
              </span>
              <span className="text-[10px] text-slate-500 block">-5/hari (Floor 60)</span>
            </div>

            <div>
              <span className="text-[10px] font-mono text-slate-400 block">Usulan Nilai AI</span>
              <span className="text-xl font-extrabold text-[#38bdf8] font-mono">
                {submission.finalScore ?? 80}
              </span>
              <span className="text-[10px] text-emerald-400 block font-semibold">Rekomendasi</span>
            </div>
          </div>

          <div>
            <span className="text-[11px] font-bold text-slate-300 block mb-1">Catatan Analisis AI:</span>
            <p className="text-xs text-slate-300 bg-[#090d16]/50 p-3 rounded-xl border border-[#1e293b] leading-relaxed">
              {submission.feedback || "Tidak ada catatan evaluasi otomatis."}
            </p>
          </div>
        </div>

        {/* Asprak Manual Override Form */}
        <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-[#1e293b]">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-xs text-white uppercase font-mono tracking-wider">
              Verifikasi & Override Nilai Manual (Asprak)
            </h4>
            <span className="text-[11px] text-slate-400">Rentang 0 - 100</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-400 font-mono">
                NILAI AKHIR *
              </label>
              <input
                type="number"
                min={0}
                max={100}
                required
                value={score}
                onChange={(e) => setScore(Number(e.target.value))}
                className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3.5 py-2.5 text-base font-extrabold font-mono text-white text-center outline-none focus:border-[#38bdf8]"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-400 font-mono">
                CATATAN REVIEW ASPRAK / FEEDBACK UNTUK REKAP
              </label>
              <textarea
                rows={2}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Tuliskan catatan perbaikan atau konfirmasi nilai..."
                className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#38bdf8] resize-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#334155] text-slate-300 hover:bg-[#1e293b] text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{isSaving ? "Menyimpan..." : "Konfirmasi & Simpan Nilai"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
