import React, { useState, useEffect, useMemo } from "react";
import { X, Trophy, FloppyDisk, Plus, Trash } from "@phosphor-icons/react";
import { Student } from "./StudentSelect";
import { AssignmentItem } from "./AssignmentModal";

export type QuizBonusBehavior = "free_laprak" | "points";

export interface QuizBonusEntry {
  nim: string;
  behavior: QuizBonusBehavior;
  points?: number;
  rank?: number;
}

export interface QuizBonusRecord {
  id: string;
  assignmentId: string;
  week: number;
  studentClass: string;
  prodi: string;
  entries: QuizBonusEntry[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface QuizBonusModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignment: AssignmentItem | null;
  studentClass: string;
  students: Student[];
  existingRecord?: QuizBonusRecord | null;
  asprakName?: string;
  onSaved: () => void;
}

interface EditableEntry {
  nim: string;
  behavior: QuizBonusBehavior;
  points: number;
}

const MAX_ENTRIES = 50;

function entriesFromRecord(record?: QuizBonusRecord | null): EditableEntry[] {
  if (Array.isArray(record?.entries) && record.entries.length > 0) {
    return record.entries.map((entry) => ({
      nim: String(entry?.nim || ""),
      behavior: entry?.behavior === "free_laprak" ? "free_laprak" : "points",
      points:
        entry?.behavior === "free_laprak"
          ? 0
          : Math.min(100, Math.max(1, Number(entry?.points) || 10)),
    }));
  }
  return [
    { nim: "", behavior: "free_laprak", points: 0 },
    { nim: "", behavior: "points", points: 10 },
    { nim: "", behavior: "points", points: 5 },
  ];
}

function RankField({
  value,
  onChange,
  students,
  otherValues,
}: {
  value: string;
  onChange: (nim: string) => void;
  students: Student[];
  otherValues: string[];
}) {
  const [query, setQuery] = useState(value);
  const [showList, setShowList] = useState(false);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const matched = useMemo(() => {
    const q = query.toLowerCase();
    return students
      .filter(
        (s) =>
          !q ||
          s.nim.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [students, query]);

  const selected = students.find((s) => s.nim === value);
  const duplicate = value !== "" && otherValues.includes(value);

  return (
    <div>
      <label className="block text-[11px] font-mono font-bold text-slate-600 mb-1">
        MAHASISWA
      </label>
      <div className="relative">
        <input
          type="text"
          value={query}
          placeholder="Ketik NIM atau nama..."
          onChange={(e) => {
            setQuery(e.target.value);
            setShowList(true);
          }}
          onFocus={() => setShowList(true)}
          onBlur={() => setTimeout(() => setShowList(false), 150)}
          className={`w-full bg-white border rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:bg-white font-mono ${
            duplicate
              ? "border-rose-400 focus:border-rose-500"
              : "border-slate-300 focus:border-[#8a0b26]"
          }`}
        />
        {showList && matched.length > 0 && (
          <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-44 overflow-y-auto">
            <button
              type="button"
              onMouseDown={() => {
                onChange("");
                setQuery("");
                setShowList(false);
              }}
              className="w-full text-left px-3 py-2 text-xs text-slate-400 hover:bg-slate-50 cursor-pointer"
            >
              Kosongkan
            </button>
            {matched.map((s) => (
              <button
                key={s.nim}
                type="button"
                onMouseDown={() => {
                  onChange(s.nim);
                  setQuery(`${s.nim} - ${s.name}`);
                  setShowList(false);
                }}
                className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 cursor-pointer border-t border-slate-100"
              >
                <span className="font-mono font-bold text-slate-900">{s.nim}</span>
                <span className="block text-slate-500 truncate">{s.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {selected && !duplicate && (
        <p className="text-[11px] text-emerald-700 font-semibold mt-1">{selected.name}</p>
      )}
      {duplicate && (
        <p className="text-[11px] text-rose-600 font-semibold mt-1">
          NIM ini sudah dipakai di peringkat lain.
        </p>
      )}
    </div>
  );
}

export const QuizBonusModal: React.FC<QuizBonusModalProps> = ({
  isOpen,
  onClose,
  assignment,
  studentClass,
  students,
  existingRecord,
  asprakName,
  onSaved,
}) => {
  const [entries, setEntries] = useState<EditableEntry[]>(() =>
    entriesFromRecord(null)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setEntries(entriesFromRecord(existingRecord));
      setErrorMsg("");
    }
  }, [isOpen, existingRecord]);

  if (!isOpen || !assignment) return null;

  const updateEntry = (index: number, patch: Partial<EditableEntry>) => {
    setEntries((prev) =>
      prev.map((entry, i) => {
        if (i !== index) return entry;
        const next = { ...entry, ...patch };
        if (next.behavior === "free_laprak") next.points = 0;
        if (
          patch.behavior === "points" &&
          next.behavior === "points" &&
          (!next.points || next.points < 1)
        ) {
          next.points = 10;
        }
        return next;
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    const filled = entries
      .map((entry) => ({ ...entry, nim: entry.nim.trim() }))
      .filter((entry) => entry.nim);

    if (filled.length === 0) {
      setErrorMsg("Minimal satu peringkat wajib diisi.");
      return;
    }
    if (new Set(filled.map((entry) => entry.nim)).size !== filled.length) {
      setErrorMsg("Satu mahasiswa tidak boleh memegang dua peringkat.");
      return;
    }
    for (let i = 0; i < filled.length; i += 1) {
      const entry = filled[i];
      if (entry.behavior === "points") {
        const points = Number(entry.points);
        if (!Number.isInteger(points) || points < 1 || points > 100) {
          setErrorMsg(`Poin peringkat ${i + 1} harus bilangan bulat 1-100.`);
          return;
        }
      }
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/quiz-bonus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId: assignment.id,
          studentClass,
          entries: filled.map((entry) => ({
            nim: entry.nim,
            behavior: entry.behavior,
            points: entry.behavior === "points" ? Number(entry.points) : 0,
          })),
          asprakName: asprakName || "Pengajar",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.message || "Gagal menyimpan bonus quiz.");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setErrorMsg("Gagal menyimpan bonus quiz. Periksa koneksi.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Trophy size={20} weight="fill" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">Bonus Quiz Mingguan</h3>
              <p className="text-[11px] font-mono text-slate-500">
                {assignment.title} - Kelas {studentClass}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-900 leading-relaxed">
            Atur jumlah peringkat sesuka hati. Tiap peringkat bisa <strong>Bebas Laprak</strong>{" "}
            (nilai otomatis 100, tidak wajib unggah) atau <strong>+ Poin</strong> dari nilai akhir
            (maks 100). Bonus langsung tervalidasi resmi untuk week ini.
          </div>

          <div className="space-y-3">
            {entries.map((entry, index) => {
              const otherValues = entries
                .filter((_, i) => i !== index)
                .map((e) => e.nim)
                .filter(Boolean);
              return (
                <div
                  key={index}
                  className="border border-slate-200 rounded-2xl p-3.5 space-y-3 bg-slate-50/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 font-mono text-[10px] font-bold">
                        #{index + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        Peringkat {index + 1}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={entry.behavior}
                        onChange={(e) =>
                          updateEntry(index, {
                            behavior: e.target.value as QuizBonusBehavior,
                          })
                        }
                        className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#8a0b26] cursor-pointer"
                      >
                        <option value="free_laprak">Bebas Laprak</option>
                        <option value="points">+ Poin</option>
                      </select>
                      {entry.behavior === "points" && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            step={1}
                            value={entry.points || ""}
                            onChange={(e) =>
                              updateEntry(index, { points: Number(e.target.value) })
                            }
                            className="w-16 bg-white border border-slate-300 rounded-xl px-2 py-1.5 text-xs font-mono text-center outline-none focus:border-[#8a0b26]"
                          />
                          <span className="text-[11px] font-mono text-slate-500">poin</span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEntries((prev) => prev.filter((_, i) => i !== index))
                        }
                        disabled={entries.length <= 1}
                        title="Hapus peringkat"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash size={15} />
                      </button>
                    </div>
                  </div>

                  {entry.behavior === "free_laprak" ? (
                    <p className="text-[10px] text-emerald-700">
                      Nilai otomatis 100 dan tervalidasi tanpa perlu unggah laporan.
                    </p>
                  ) : (
                    <p className="text-[10px] text-blue-700">
                      Ditambahkan ke nilai akhir mahasiswa, maksimal 100.
                    </p>
                  )}

                  <RankField
                    value={entry.nim}
                    onChange={(nim) => updateEntry(index, { nim })}
                    students={students}
                    otherValues={otherValues}
                  />
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              setEntries((prev) => [
                ...prev,
                { nim: "", behavior: "points", points: 10 },
              ])
            }
            disabled={entries.length >= MAX_ENTRIES}
            className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-[#8a0b26] hover:bg-[#fdf2f4] text-slate-700 hover:text-[#8a0b26] text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Plus size={15} weight="bold" />
            <span>Tambah Peringkat</span>
          </button>

          {errorMsg && (
            <p className="text-[11px] text-rose-600 font-semibold bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full px-4 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <FloppyDisk size={16} weight="bold" />
            <span>{isSaving ? "Menyimpan..." : "Simpan & Terapkan Bonus"}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
