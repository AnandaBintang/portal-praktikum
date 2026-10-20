import React, { useState, useEffect, useMemo } from "react";
import { X, Trophy, FloppyDisk } from "@phosphor-icons/react";
import { Student } from "./StudentSelect";
import { AssignmentItem } from "./AssignmentModal";

export interface QuizBonusRecord {
  id: string;
  assignmentId: string;
  week: number;
  studentClass: string;
  prodi: string;
  rank1Nim: string;
  rank2Nim: string;
  rank3Nim: string;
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

function RankField({
  label,
  bonusLabel,
  value,
  onChange,
  students,
  otherValues,
}: {
  label: string;
  bonusLabel: string;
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
      <label className="block text-xs font-bold text-slate-900 mb-1">
        {label}{" "}
        <span className="font-mono font-semibold text-amber-700">{bonusLabel}</span>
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
          className={`w-full bg-slate-50 border rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:bg-white font-mono ${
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
  const [rank1, setRank1] = useState("");
  const [rank2, setRank2] = useState("");
  const [rank3, setRank3] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setRank1(existingRecord?.rank1Nim || "");
      setRank2(existingRecord?.rank2Nim || "");
      setRank3(existingRecord?.rank3Nim || "");
      setErrorMsg("");
    }
  }, [isOpen, existingRecord]);

  if (!isOpen || !assignment) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    const filled = [rank1.trim(), rank2.trim(), rank3.trim()].filter(Boolean);
    if (filled.length === 0) {
      setErrorMsg("Minimal satu peringkat (1-3) wajib diisi.");
      return;
    }
    if (new Set(filled).size !== filled.length) {
      setErrorMsg("Satu mahasiswa tidak boleh memegang dua peringkat.");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch("/api/quiz-bonus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId: assignment.id,
          studentClass,
          rank1Nim: rank1.trim(),
          rank2Nim: rank2.trim(),
          rank3Nim: rank3.trim(),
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
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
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
            Rank 1 = bebas laprak (otomatis 100, boleh kosong). Rank 2 = +10, Rank 3 = +5 dari
            nilai akhir (maks 100). Bonus langsung tervalidasi resmi untuk week ini.
          </div>

          <RankField
            label="Peringkat 1"
            bonusLabel="(Bebas Laprak, 100)"
            value={rank1}
            onChange={setRank1}
            students={students}
            otherValues={[rank2, rank3]}
          />
          <RankField
            label="Peringkat 2"
            bonusLabel="(+10)"
            value={rank2}
            onChange={setRank2}
            students={students}
            otherValues={[rank1, rank3]}
          />
          <RankField
            label="Peringkat 3"
            bonusLabel="(+5)"
            value={rank3}
            onChange={setRank3}
            students={students}
            otherValues={[rank1, rank2]}
          />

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
