import React from "react";
import { Modal } from "./Modal";
import { WarningCircle, ArrowsClockwise, FilePdf, X } from "@phosphor-icons/react";

interface ResubmitConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  studentName: string;
  studentNim: string;
  assignmentTitle: string;
  previousSubmittedAt: string;
  previousFileName: string;
  newFileName: string;
  isSubmitting?: boolean;
}

export const ResubmitConfirmModal: React.FC<ResubmitConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  studentName,
  studentNim,
  assignmentTitle,
  previousSubmittedAt,
  previousFileName,
  newFileName,
  isSubmitting = false,
}) => {
  if (!isOpen) return null;

  const formattedPrevDate = new Date(previousSubmittedAt).toLocaleString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Modal onClose={onClose} label="Konfirmasi pengumpulan ulang" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 relative text-slate-800">
        <button
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X size={20} />
        </button>

        {/* Warning Icon & Title */}
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0 shadow-inner">
            <WarningCircle size={28} weight="fill" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display font-extrabold text-lg text-slate-900">
              Konfirmasi Pengumpulan Ulang
            </h3>
            <p className="text-xs text-slate-500">
              Anda sebelumnya telah mengumpulkan tugas ini. Harap konfirmasi sebelum melanjutkan.
            </p>
          </div>
        </div>

        {/* Comparison Card */}
        <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 space-y-3 text-xs">
          <div className="space-y-1 text-slate-700">
            <p className="font-bold text-slate-900 text-sm">{studentName} ({studentNim})</p>
            <p className="text-amber-800 font-semibold">{assignmentTitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-amber-200/60">
            {/* Previous File */}
            <div className="p-2.5 bg-white/80 rounded-xl border border-amber-200 space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
                Berkas Terkirim Sebelumnya:
              </span>
              <div className="flex items-center gap-1.5 text-slate-700">
                <FilePdf size={16} className="text-slate-500 shrink-0" weight="fill" />
                <span className="font-mono text-[11px] truncate font-medium">{previousFileName}</span>
              </div>
              <span className="text-[10px] text-slate-500 block">
                Dikirim: {formattedPrevDate} WIB
              </span>
            </div>

            {/* New File */}
            <div className="p-2.5 bg-white rounded-xl border border-rose-300 ring-1 ring-rose-300 space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-[#8a0b26] block">
                Berkas Baru Pengganti:
              </span>
              <div className="flex items-center gap-1.5 text-slate-900">
                <FilePdf size={16} className="text-rose-600 shrink-0" weight="fill" />
                <span className="font-mono text-[11px] truncate font-bold">{newFileName}</span>
              </div>
              <span className="text-[10px] text-rose-700 font-semibold block">
                Akan menimpa berkas lama
              </span>
            </div>
          </div>
        </div>

        {/* Warning text */}
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 text-xs leading-relaxed">
          <p>
            <strong>Peringatan:</strong> Pengiriman berkas baru akan secara permanen menimpa laporan sebelumnya dan mencatat stempel waktu pengumpulan yang baru.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal & Kembali
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Memproses Pengumpulan Ulang...</span>
              </>
            ) : (
              <>
                <ArrowsClockwise size={16} weight="bold" />
                <span>Ya, Timpa & Kirim Ulang</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
