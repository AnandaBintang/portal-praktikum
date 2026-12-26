import React, { useState } from "react";
import { Plus, Users, X } from "@phosphor-icons/react";

interface GroupMemberInputProps {
  leaderNim: string;
  selectedNims: string[];
  onChange: (nims: string[]) => void;
  disabled?: boolean;
}

/**
 * Anggota kelompok dimasukkan lewat NIM. Daftar mahasiswa tidak lagi dimuat di halaman publik,
 * jadi nama tidak ditampilkan; server memastikan NIM terdaftar dan sekelas dengan perwakilan.
 */
export const GroupMemberInput: React.FC<GroupMemberInputProps> = ({
  leaderNim,
  selectedNims,
  onChange,
  disabled = false,
}) => {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const add = () => {
    const nim = value.trim();
    if (!/^\d{6,20}$/.test(nim)) {
      setError("NIM harus berupa 6 sampai 20 angka.");
      return;
    }
    if (nim === leaderNim) {
      setError("NIM perwakilan tidak perlu dimasukkan lagi.");
      return;
    }
    if (selectedNims.includes(nim)) {
      setError("NIM sudah ada di daftar.");
      return;
    }
    onChange([...selectedNims, nim]);
    setValue("");
    setError("");
  };

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Users size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={value}
            disabled={disabled || !leaderNim}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder={leaderNim ? "NIM anggota, lalu Tambah" : "Verifikasi identitas perwakilan dulu..."}
            aria-label="NIM anggota kelompok"
            className="w-full bg-white border border-slate-300 rounded-xl py-3 pl-9 pr-3 text-sm outline-none focus:border-[#8a0b26] focus:ring-2 focus:ring-[#8a0b26]/20 disabled:bg-slate-100 disabled:opacity-60"
          />
        </div>
        <button
          type="button"
          onClick={add}
          disabled={disabled || !leaderNim}
          className="px-4 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus size={14} weight="bold" />
          Tambah
        </button>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}

      {selectedNims.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedNims.map((nim) => (
            <span
              key={nim}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#fdf2f4] border border-[#8a0b26]/30 text-xs font-semibold text-[#8a0b26]"
            >
              <span className="font-mono">{nim}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(selectedNims.filter((n) => n !== nim))}
                className="p-0.5 rounded hover:bg-[#8a0b26]/10 cursor-pointer"
                title="Hapus dari kelompok"
                aria-label={`Hapus ${nim} dari kelompok`}
              >
                <X size={13} weight="bold" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
