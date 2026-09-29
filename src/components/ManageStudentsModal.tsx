import React, { useState, useMemo } from "react";
import { X, Trash } from "@phosphor-icons/react";
import { Student } from "./StudentSelect";

interface ManageStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Student[];
  onRefresh: () => void;
  authorizedClasses?: string[];
}

export const ManageStudentsModal: React.FC<ManageStudentsModalProps> = ({
  isOpen,
  onClose,
  students,
  onRefresh,
  authorizedClasses,
}) => {
  const [activeTab, setActiveTab] = useState<"list" | "add" | "bulk">("list");
  const [newNim, setNewNim] = useState("");
  const [newName, setNewName] = useState("");

  const defaultClass = useMemo(() => {
    if (authorizedClasses && authorizedClasses.length > 0 && !authorizedClasses.includes("*")) {
      return authorizedClasses[0];
    }
    return "IF-50-REG-04";
  }, [authorizedClasses]);

  const [newClass, setNewClass] = useState(defaultClass);
  const [bulkText, setBulkText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [msg, setMsg] = useState("");

  const filteredStudents = useMemo(() => {
    if (!authorizedClasses || authorizedClasses.includes("*")) {
      return students;
    }
    return students.filter((s) => authorizedClasses.includes(s.class));
  }, [students, authorizedClasses]);

  if (!isOpen) return null;

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMsg("");
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim: newNim, name: newName, studentClass: newClass }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg(`Mahasiswa ${newName} berhasil ditambahkan.`);
        setNewNim("");
        setNewName("");
        onRefresh();
        setActiveTab("list");
      } else {
        setMsg(data.message || "Gagal menambahkan mahasiswa.");
      }
    } catch {
      setMsg("Terjadi kesalahan jaringan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMsg("");
    try {
      const res = await fetch("/api/students/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: bulkText, defaultClass: newClass }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg(`Berhasil mengimpor ${data.addedCount} mahasiswa baru.`);
        setBulkText("");
        onRefresh();
        setActiveTab("list");
      } else {
        setMsg(data.message || "Gagal impor data.");
      }
    } catch {
      setMsg("Terjadi kesalahan koneksi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (nim: string, name: string) => {
    if (!confirm(`Hapus mahasiswa ${name} (${nim}) dari daftar?`)) return;
    try {
      const res = await fetch(`/api/students/${nim}`, { method: "DELETE" });
      if (res.ok) {
        onRefresh();
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] flex flex-col text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X size={20} />
        </button>

        <div>
          <h3 className="font-display font-extrabold text-xl text-slate-900">
            Kelola Master Data Mahasiswa
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar peserta praktikum Algoritma & Pemrograman 1 yang dapat memilih tugas.
          </p>
        </div>

        {/* Tab Buttons */}
        <div className="flex gap-2 border-b border-slate-200 pb-2 text-xs font-semibold">
          <button
            onClick={() => setActiveTab("list")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "list"
                ? "bg-[#fdf2f4] text-[#8a0b26] font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            Daftar Mahasiswa ({filteredStudents.length})
          </button>
          <button
            onClick={() => setActiveTab("add")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "add"
                ? "bg-[#fdf2f4] text-[#8a0b26] font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            + Tambah Satuan
          </button>
          <button
            onClick={() => setActiveTab("bulk")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "bulk"
                ? "bg-[#fdf2f4] text-[#8a0b26] font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            Impor CSV / Massal
          </button>
        </div>

        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
            {msg}
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === "list" && (
            <div className="divide-y divide-slate-100">
              {filteredStudents.map((std, i) => (
                <div key={std.nim} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-400 text-[11px] w-6">{i + 1}.</span>
                    <div>
                      <p className="font-semibold text-slate-800">{std.name}</p>
                      <p className="text-[11px] font-mono text-slate-500">{std.nim} - {std.class}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(std.nim, std.name)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Hapus"
                  >
                    <Trash size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeTab === "add" && (
            <form onSubmit={handleAddSingle} className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 font-mono">NIM *</label>
                  <input
                    type="text"
                    required
                    placeholder="108072600125"
                    value={newNim}
                    onChange={(e) => setNewNim(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 font-mono">KELAS *</label>
                  <input
                    type="text"
                    required
                    placeholder="IF-50-REG-04"
                    value={newClass}
                    onChange={(e) => setNewClass(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 font-mono">NAMA LENGKAP *</label>
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap Mahasiswa..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                {isSubmitting ? "Menyimpan..." : "+ Simpan Mahasiswa Baru"}
              </button>
            </form>
          )}

          {activeTab === "bulk" && (
            <form onSubmit={handleBulkImport} className="space-y-4 py-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 font-mono">
                  PASTE DATA CSV ATAU TEKS (NIM, NAMA, KELAS)
                </label>
                <textarea
                  rows={6}
                  required
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={`108072600125, Daffa Alfarizi, IF-50-REG-04\n108072600126, Elsa Maharani, IF-50-REG-04`}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
                />
                <p className="text-[10px] text-slate-500">
                  Format per baris: <code>NIM, Nama Mahasiswa, [Kelas]</code> (dipisah koma atau tab).
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                {isSubmitting ? "Mengimpor..." : "Proses Impor Mahasiswa"}
              </button>
            </form>
          )}
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
