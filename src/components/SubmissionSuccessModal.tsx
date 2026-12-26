import React from "react";
import { Modal } from "./Modal";
import { CheckCircle, Clock, FileArchive, FilePdf, X } from "@phosphor-icons/react";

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
    isResubmission?: boolean;
    memberCount?: number;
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
    <Modal onClose={onClose} label="Pengumpulan berhasil" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>

        <div className="text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-[#fdf2f4] border border-[#fecdd3] text-[#8a0b26] flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle size={36} weight="fill" />
          </div>
          <div>
            {data.isResubmission && (
              <div className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono uppercase bg-amber-100 text-amber-800 border border-amber-300 mb-1.5">
                Pengumpulan Ulang (Diperbarui)
              </div>
            )}
            <h3 className="font-display font-extrabold text-xl text-slate-900">
              {data.isResubmission ? "Laporan Berhasil Diperbarui" : "Laporan Berhasil Dikumpulkan"}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {data.memberCount && data.memberCount > 1
                ? `Laporan kelompok tercatat untuk ${data.memberCount} anggota.`
                : data.isResubmission
                ? "Berkas laporan sebelumnya telah berhasil digantikan dengan berkas baru."
                : "Tanggapan Anda telah dicatat dalam sistem praktikum."}
            </p>
          </div>
        </div>

        {/* Details Card */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
          <div className="flex justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Mahasiswa:</span>
            <span className="font-semibold text-slate-900 text-right">
              {data.studentName} <span className="font-mono text-slate-500 block sm:inline">({data.studentNim})</span>
            </span>
          </div>

          <div className="flex justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Tugas Pekanan:</span>
            <span className="font-semibold text-[#8a0b26] text-right truncate max-w-[200px]">
              {data.assignmentTitle}
            </span>
          </div>

          <div className="flex justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Waktu Kirim:</span>
            <span className="font-mono text-slate-700">{formattedDate} WIB</span>
          </div>

          <div className="flex justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Status Waktu:</span>
            {data.isLate ? (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 font-mono font-bold text-[11px]">
                Terlambat {data.daysLate} Hari
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 font-mono font-bold text-[11px]">
                Tepat Waktu
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1 text-slate-700">
            {data.fileName.toLowerCase().endsWith(".zip") ? <FileArchive size={18} className="text-amber-700 shrink-0" weight="fill" /> : <FilePdf size={18} className="text-rose-600 shrink-0" weight="fill" />}
            <span className="truncate flex-1 font-mono text-[11px]">{data.fileName}</span>
            <span className="text-slate-500 font-mono text-[10px]">{data.fileSize}</span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
        >
          Selesai & Tutup
        </button>
      </div>
    </Modal>
  );
};
