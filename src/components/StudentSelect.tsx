import React, { useState, useRef, useEffect } from "react";
import { MagnifyingGlass, Check, CaretDown, User } from "@phosphor-icons/react";

export interface Student {
  nim: string;
  name: string;
  class: string;
}

interface StudentSelectProps {
  students: Student[];
  selectedNim: string;
  onSelect: (student: Student) => void;
  disabled?: boolean;
}

export const StudentSelect: React.FC<StudentSelectProps> = ({
  students,
  selectedNim,
  onSelect,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedStudent = students.find((s) => s.nim === selectedNim);

  const filteredStudents = students.filter(
    (s) =>
      s.nim.toLowerCase().includes(query.toLowerCase()) ||
      s.name.toLowerCase().includes(query.toLowerCase())
  );

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider font-mono">
        PILIH IDENTITAS MAHASISWA *
      </label>

      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-[#0f172a] border rounded-xl px-4 py-3 text-left flex items-center justify-between transition-all ${
          isOpen ? "border-[#38bdf8] ring-1 ring-[#38bdf8]" : "border-[#334155] hover:border-slate-500"
        } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#1e293b] flex items-center justify-center text-slate-400 shrink-0">
            <User size={18} weight="bold" />
          </div>
          {selectedStudent ? (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{selectedStudent.name}</p>
              <p className="text-xs font-mono text-[#38bdf8]">{selectedStudent.nim} · {selectedStudent.class}</p>
            </div>
          ) : (
            <span className="text-sm text-slate-400">Cari berdasarkan Nama atau NIM...</span>
          )}
        </div>
        <CaretDown size={18} className={`text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 mt-2 w-full bg-[#0f172a] border border-[#334155] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          {/* Search Input Box */}
          <div className="p-3 border-b border-[#1e293b] bg-[#0c1322] flex items-center gap-2">
            <MagnifyingGlass size={16} className="text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik NIM atau nama mahasiswa..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-500 outline-none font-sans"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-xs text-slate-400 hover:text-white px-1"
              >
                Clear
              </button>
            )}
          </div>

          {/* Student List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-[#1e293b]/50">
            {filteredStudents.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                Tidak ada mahasiswa dengan kata kunci "{query}"
              </div>
            ) : (
              filteredStudents.map((student) => {
                const isSelected = student.nim === selectedNim;
                return (
                  <button
                    key={student.nim}
                    type="button"
                    onClick={() => {
                      onSelect(student);
                      setIsOpen(false);
                      setQuery("");
                    }}
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between transition-colors ${
                      isSelected ? "bg-[#1e293b] text-[#38bdf8]" : "hover:bg-[#162238] text-slate-200"
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold">{student.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{student.nim} ({student.class})</p>
                    </div>
                    {isSelected && <Check size={16} className="text-[#38bdf8]" weight="bold" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2 border-t border-[#1e293b] bg-[#0c1322] text-center text-[10px] text-slate-400 font-mono">
            Total {filteredStudents.length} Mahasiswa Terdaftar
          </div>
        </div>
      )}
    </div>
  );
};
