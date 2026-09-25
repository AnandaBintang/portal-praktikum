import React from "react";
import { CheckCircle, Clock, FilePdf, X } from "@phosphor-icons/react";

interface SubmissionSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: {
    studentName: string;
    studentNim: string;
    assignmentTitle: string;
    fileName: string;
    fileSize: string;
    submittedAt: string;
    isLate: boolean;
    daysLate: number;
  } | null;
}

export const SubmissionSuccessModal: React.FC<SubmissionSuccessModalProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  if (!isOpen || !data) return null;

  const formattedDate = new Date(data.submittedAt).toLocaleString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-[#0f172a] border border-[#334155] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#1e293b] transition-colors"
        >
          <X size={20} />
        </button>

        <div className="text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle size={36} weight="fill" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-xl text-white">
              Laporan Berhasil Dikumpulkan
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Berkas Anda telah dicatat dalam basis data praktikum.
            </p>
          </div>
        </div>

        {/* Details Card */}
        <div className="p-4 rounded-2xl bg-[#090d16] border border-[#1e293b] space-y-3 text-xs">
          <div className="flex justify-between border-b border-[#1e293b] pb-2">
            <span className="text-slate-400">Mahasiswa:</span>
            <span className="font-semibold text-white text-right">
              {data.studentName} <span className="font-mono text-slate-400 block sm:inline">({data.studentNim})</span>
            </span>
          </div>

          <div className="flex justify-between border-b border-[#1e293b] pb-2">
            <span className="text-slate-400">Modul Tugas:</span>
            <span className="font-semibold text-[#38bdf8] text-right truncate max-w-[200px]">
              {data.assignmentTitle}
            </span>
          </div>

          <div className="flex justify-between border-b border-[#1e293b] pb-2">
            <span className="text-slate-400">Waktu Kirim:</span>
            <span className="font-mono text-slate-200">{formattedDate} WIB</span>
          </div>

          <div className="flex justify-between border-b border-[#1e293b] pb-2">
            <span className="text-slate-400">Status Waktu:</span>
            {data.isLate ? (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30 font-mono font-bold text-[11px]">
                Terlambat {data.daysLate} Hari
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono font-bold text-[11px]">
                Tepat Waktu
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1 text-slate-300">
            <FilePdf size={18} className="text-rose-400 shrink-0" weight="fill" />
            <span className="truncate flex-1 font-mono text-[11px]">{data.fileName}</span>
            <span className="text-slate-500 font-mono text-[10px]">{data.fileSize}</span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
        >
          Selesai & Tutup
        </button>
      </div>
    </div>
  );
};
