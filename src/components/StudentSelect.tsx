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
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-white border rounded-xl px-4 py-3 text-left flex items-center justify-between transition-all ${
          isOpen
            ? "border-[#8a0b26] ring-2 ring-[#8a0b26]/20"
            : "border-slate-300 hover:border-slate-400"
        } ${disabled ? "opacity-50 cursor-not-allowed bg-slate-100" : "cursor-pointer shadow-xs"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#fdf2f4] flex items-center justify-center text-[#8a0b26] shrink-0">
            <User size={18} weight="bold" />
          </div>
          {selectedStudent ? (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">{selectedStudent.name}</p>
              <p className="text-xs font-mono text-[#8a0b26]">{selectedStudent.nim} - {selectedStudent.class}</p>
            </div>
          ) : (
            <span className="text-xs sm:text-sm text-slate-500 truncate">
              {students.length === 0
                ? "Belum ada mahasiswa terdaftar di kelas ini..."
                : "Cari berdasarkan Nama atau NIM..."}
            </span>
          )}
        </div>
        <CaretDown size={18} className={`text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 mt-2 w-full bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          {/* Search Input Box */}
          <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <MagnifyingGlass size={16} className="text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik NIM atau nama mahasiswa..."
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

          {/* Student List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {students.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Belum ada data mahasiswa untuk kelas ini. Mahasiswa dapat ditambahkan oleh Asprak.
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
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
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#fdf2f4] text-[#8a0b26]"
                        : "hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div>
                      <p className={`text-xs ${isSelected ? "font-bold text-[#8a0b26]" : "font-semibold text-slate-800"}`}>
                        {student.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{student.nim} ({student.class})</p>
                    </div>
                    {isSelected && <Check size={16} className="text-[#8a0b26]" weight="bold" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2.5 border-t border-slate-100 bg-slate-50 text-center text-[11px] text-slate-500 font-mono">
            Total {filteredStudents.length} Mahasiswa Terdaftar
          </div>
        </div>
      )}
    </div>
  );
};
