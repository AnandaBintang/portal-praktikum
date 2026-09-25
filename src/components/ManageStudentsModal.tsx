import React, { useState } from "react";
import { X, UserPlus, Trash, PencilSimple, UploadSimple, Plus, Check } from "@phosphor-icons/react";
import { Student } from "./StudentSelect";

interface ManageStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Student[];
  onRefresh: () => void;
}

export const ManageStudentsModal: React.FC<ManageStudentsModalProps> = ({
  isOpen,
  onClose,
  students,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<"list" | "add" | "bulk">("list");
  const [newNim, setNewNim] = useState("");
  const [newName, setNewName] = useState("");
  const [newClass, setNewClass] = useState("IF-01");
  const [bulkText, setBulkText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [msg, setMsg] = useState("");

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
        setMsg(`Berhasil mengimpor ${data.addedCount} mahasiswa baru!`);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-[#0f172a] border border-[#334155] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#1e293b]"
        >
          <X size={20} />
        </button>

        <div>
          <h3 className="font-display font-extrabold text-xl text-white">
            Kelola Master Data Mahasiswa
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Daftar peserta praktikum Algoritma & Pemrograman 1 yang dapat memilih tugas.
          </p>
        </div>

        {/* Tab Buttons */}
        <div className="flex gap-2 border-b border-[#1e293b] pb-2 text-xs font-semibold">
          <button
            onClick={() => setActiveTab("list")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "list" ? "bg-[#1e293b] text-[#38bdf8]" : "text-slate-400 hover:text-white"
            }`}
          >
            Daftar Mahasiswa ({students.length})
          </button>
          <button
            onClick={() => setActiveTab("add")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "add" ? "bg-[#1e293b] text-[#38bdf8]" : "text-slate-400 hover:text-white"
            }`}
          >
            + Tambah Satuan
          </button>
          <button
            onClick={() => setActiveTab("bulk")}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
              activeTab === "bulk" ? "bg-[#1e293b] text-[#38bdf8]" : "text-slate-400 hover:text-white"
            }`}
          >
            Impor CSV / Massal
          </button>
        </div>

        {msg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs">
            {msg}
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === "list" && (
            <div className="divide-y divide-[#1e293b]">
              {students.map((std, i) => (
                <div key={std.nim} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-500 text-[11px] w-6">{i + 1}.</span>
                    <div>
                      <p className="font-semibold text-white">{std.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{std.nim} · {std.class}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(std.nim, std.name)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-colors"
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
                  <label className="text-[11px] font-semibold text-slate-300 font-mono">NIM *</label>
                  <input
                    type="text"
                    required
                    placeholder="103012300021"
                    value={newNim}
                    onChange={(e) => setNewNim(e.target.value)}
                    className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#38bdf8] font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 font-mono">KELAS *</label>
                  <input
                    type="text"
                    required
                    placeholder="IF-01"
                    value={newClass}
                    onChange={(e) => setNewClass(e.target.value)}
                    className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#38bdf8] font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-300 font-mono">NAMA LENGKAP *</label>
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap Mahasiswa..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#38bdf8]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                {isSubmitting ? "Menyimpan..." : "+ Simpan Mahasiswa Baru"}
              </button>
            </form>
          )}

          {activeTab === "bulk" && (
            <form onSubmit={handleBulkImport} className="space-y-4 py-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-300 font-mono">
                  PASTE DATA CSV ATAU TEKS (NIM, NAMA, KELAS)
                </label>
                <textarea
                  rows={6}
                  required
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={`103012300021, Daffa Alfarizi, IF-01\n103012300022, Elsa Maharani, IF-01\n103012300023, Fajar Nugraha, IF-01`}
                  className="w-full bg-[#090d16] border border-[#334155] rounded-xl p-3 text-xs text-slate-200 outline-none focus:border-[#38bdf8] font-mono"
                />
                <p className="text-[10px] text-slate-500">
                  Format per baris: <code>NIM, Nama Mahasiswa, [Kelas]</code> (dipisah koma atau tab).
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                {isSubmitting ? "Mengimpor..." : "Proses Impor Mahasiswa"}
              </button>
            </form>
          )}
        </div>

        <div className="pt-3 border-t border-[#1e293b] flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#1e293b] hover:bg-[#243247] text-white text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
