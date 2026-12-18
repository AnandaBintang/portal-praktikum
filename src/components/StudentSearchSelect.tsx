import { useEffect, useMemo, useState } from "react";

interface StudentOption {
  nim: string;
  name: string;
}

interface StudentSearchSelectProps {
  students: StudentOption[];
  value: string;
  onChange: (nim: string) => void;
  disabled?: boolean;
  inputId?: string;
}

export function StudentSearchSelect({
  students,
  value,
  onChange,
  disabled = false,
  inputId = "onsite-student-picker",
}: StudentSearchSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  const selected = students.find((s) => s.nim === value) || null;
  const selectedLabel = selected ? `${selected.nim} — ${selected.name}` : "";

  useEffect(() => {
    if (selected) {
      setQuery(`${selected.nim} — ${selected.name}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.nim]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q === selectedLabel.toLowerCase()) return students;
    return students.filter(
      (s) => s.nim.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
  }, [query, students, selectedLabel]);

  const choose = (student: StudentOption) => {
    onChange(student.nim);
    setQuery(`${student.nim} — ${student.name}`);
    setOpen(false);
    setHighlighted(0);
  };

  return (
    <div className="relative">
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls="onsite-student-options"
        autoComplete="off"
        disabled={disabled}
        value={query}
        onFocus={() => {
          if (!disabled) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setOpen(true);
          setHighlighted(0);
          if (value) onChange("");
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHighlighted((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlighted((prev) => Math.max(0, prev - 1));
          } else if (e.key === "Enter" && open && filtered[highlighted]) {
            e.preventDefault();
            choose(filtered[highlighted]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder={
          disabled
            ? "Pilih kelas terlebih dahulu"
            : "Cari NIM atau nama mahasiswa..."
        }
        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-3 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white disabled:opacity-50"
      />
      {open && !disabled && (
        <div
          id="onsite-student-options"
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-slate-500">
              Tidak ada mahasiswa yang cocok.
            </p>
          ) : (
            filtered.map((student, idx) => (
              <button
                key={student.nim}
                type="button"
                role="option"
                aria-selected={student.nim === value}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlighted(idx)}
                onClick={() => choose(student)}
                className={`w-full text-left px-3 py-2 text-xs flex items-baseline gap-2 cursor-pointer ${
                  idx === highlighted ? "bg-[#fdf2f4]" : "bg-white"
                } ${student.nim === value ? "text-[#8a0b26]" : "text-slate-700"}`}
              >
                <span className="font-mono font-bold shrink-0">{student.nim}</span>
                <span className="truncate">{student.name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
