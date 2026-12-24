import React, { useLayoutEffect, useRef } from "react";

/**
 * Modal di atas <dialog> native: fokus terkurung, Escape menutup, fokus kembali ke pemicu.
 * className menata lapisan penuh layar (latar + posisi panel).
 */
export const Modal: React.FC<{ onClose: () => void; label: string; className: string; children: React.ReactNode }> = ({
  onClose,
  label,
  className,
  children,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  // Layout effect: close() harus jalan selagi elemen masih di dokumen agar fokus dikembalikan.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // "cancel" dari pemilih berkas ikut menggelembung
        e.preventDefault();
        onClose();
      }}
      // Browser bisa memaksa tutup (Escape berulang); samakan state React.
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      className={`m-0 h-full w-full max-h-none max-w-none border-0 backdrop:bg-transparent ${className}`}
    >
      {children}
    </dialog>
  );
};
