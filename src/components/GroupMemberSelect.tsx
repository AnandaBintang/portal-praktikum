import React, { useState, useMemo, useRef, useEffect } from "react";
import { MagnifyingGlass, Check, CaretDown, Users, X } from "@phosphor-icons/react";
import { Student } from "./StudentSelect";

interface GroupMemberSelectProps {
  students: Student[];
  leaderNim: string;
  selectedNims: string[];
  onChange: (nims: string[]) => void;
  disabled?: boolean;
}

export const GroupMemberSelect: React.FC<GroupMemberSelectProps> = ({
  students,
  leaderNim,
  selectedNims,
  onChange,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Kandidat = sekelas dengan ketua, tidak termasuk ketua
  const leader = students.find((s) => s.nim === leaderNim);
  const candidates = useMemo(() => {
    if (!leader) return students.filter((s) => s.nim !== leaderNim);
    return students.filter((s) => s.class === leader.class && s.nim !== leaderNim);
  }, [students, leader, leaderNim]);

  const filtered = candidates.filter(
    (s) =>
      s.nim.toLowerCase().includes(query.toLowerCase()) ||
      s.name.toLowerCase().includes(query.toLowerCase())
  );

  const selectedStudents = selectedNims
    .map((nim) => students.find((s) => s.nim === nim))
    .filter(Boolean) as Student[];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggle = (nim: string) => {
    if (selectedNims.includes(nim)) {
      onChange(selectedNims.filter((n) => n !== nim));
    } else {
      onChange([...selectedNims, nim]);
    }
  };

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <button
        type="button"
        disabled={disabled || !leaderNim}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-white border rounded-xl px-4 py-3 text-left flex items-center justify-between transition-all ${
          isOpen
            ? "border-[#8a0b26] ring-2 ring-[#8a0b26]/20"
            : "border-slate-300 hover:border-slate-400"
        } ${disabled || !leaderNim ? "opacity-50 cursor-not-allowed bg-slate-100" : "cursor-pointer shadow-xs"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#fdf2f4] flex items-center justify-center text-[#8a0b26] shrink-0">
            <Users size={18} weight="bold" />
          </div>
          <span className="text-xs sm:text-sm text-slate-500 truncate">
            {!leaderNim
              ? "Pilih perwakilan kelompok dulu..."
              : selectedNims.length === 0
              ? "Cari dan centang anggota kelompok..."
              : `${selectedNims.length} anggota dipilih (+ ketua)`}
          </span>
        </div>
        <CaretDown size={18} className={`text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-2 w-full bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <MagnifyingGlass size={16} className="text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik NIM atau nama anggota..."
              className="w-full bg-transparent text-xs text-slate-900 placeholder-slate-400 outline-none font-sans"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-xs text-slate-400 hover:text-slate-700 px-1 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Tidak ada mahasiswa dengan kata kunci "{query}"
              </div>
            ) : (
              filtered.map((student) => {
                const isChecked = selectedNims.includes(student.nim);
                return (
                  <button
                    key={student.nim}
                    type="button"
                    onClick={() => toggle(student.nim)}
                    className={`w-full px-4 py-2.5 text-left flex items-center gap-3 transition-colors cursor-pointer ${
                      isChecked ? "bg-[#fdf2f4]" : "hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                        isChecked ? "bg-[#8a0b26] border-[#8a0b26] text-white" : "border-slate-300 bg-white"
                      }`}
                    >
                      {isChecked && <Check size={13} weight="bold" />}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-xs truncate ${isChecked ? "font-bold text-[#8a0b26]" : "font-semibold text-slate-800"}`}>
                        {student.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{student.nim} ({student.class})</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2.5 border-t border-slate-100 bg-slate-50 text-center text-[11px] text-slate-500 font-mono">
            {selectedNims.length} anggota dipilih (min 1 selain ketua)
          </div>
        </div>
      )}

      {selectedStudents.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2.5">
          {selectedStudents.map((s) => (
            <span
              key={s.nim}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#fdf2f4] border border-[#8a0b26]/30 text-xs font-semibold text-[#8a0b26]"
            >
              <span className="font-mono">{s.nim}</span>
              <span className="max-w-[140px] truncate font-sans">{s.name}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggle(s.nim)}
                className="p-0.5 rounded hover:bg-[#8a0b26]/10 cursor-pointer"
                title="Hapus dari kelompok"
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
