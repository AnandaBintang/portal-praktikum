import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./Modal";
import { confirmDialog } from "./dialogs";
import { Key, MagnifyingGlass, PencilSimple, Trash, X } from "@phosphor-icons/react";
import { Student } from "../types/student";

interface IssuedPin {
  nim: string;
  name: string;
  class: string;
  pin: string;
}

interface ManageStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Student[];
  onRefresh: () => void;
  authorizedClasses?: string[];
  initialClass?: string;
}

export const ManageStudentsModal: React.FC<ManageStudentsModalProps> = ({
  isOpen,
  onClose,
  students,
  onRefresh,
  authorizedClasses,
  initialClass,
}) => {
  const [activeTab, setActiveTab] = useState<"list" | "add" | "bulk">("list");
  const [activeClass, setActiveClass] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [newNim, setNewNim] = useState("");
  const [newName, setNewName] = useState("");
  const [newClass, setNewClass] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [editingNim, setEditingNim] = useState("");
  const [editName, setEditName] = useState("");
  const [editClass, setEditClass] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editNotify, setEditNotify] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgType, setMsgType] = useState<"success" | "error">("success");
  // PIN yang baru dibuat; hanya ada di memori dan tampil sekali (server hanya menyimpan hash).
  const [issuedPins, setIssuedPins] = useState<IssuedPin[] | null>(null);
  const wasOpenRef = useRef(false);

  const scopedStudents = useMemo(() => {
    if (!authorizedClasses || authorizedClasses.includes("*")) {
      return students;
    }
    return students.filter((s) => authorizedClasses.includes(s.class));
  }, [students, authorizedClasses]);

  const classes = useMemo(() => {
    const set = new Set<string>();
    if (authorizedClasses && !authorizedClasses.includes("*")) {
      authorizedClasses.forEach((cls) => set.add(cls));
    }
    scopedStudents.forEach((s) => set.add(s.class));
    if (initialClass) set.add(initialClass);
    return [...set].filter(Boolean).sort();
  }, [authorizedClasses, scopedStudents, initialClass]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setIssuedPins(null); // PIN tidak boleh bertahan di memori setelah modal ditutup
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const preferred =
        initialClass && classes.includes(initialClass)
          ? initialClass
          : classes[0] || "";
      setActiveClass(preferred);
      setSearchQuery("");
      setActiveTab("list");
      setMsg("");
      setMsgType("success");
      setEditingNim("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialClass]);

  const currentClass = classes.includes(activeClass)
    ? activeClass
    : initialClass && classes.includes(initialClass)
    ? initialClass
    : classes[0] || "";

  useEffect(() => {
    if (currentClass) setNewClass(currentClass);
  }, [currentClass]);

  const activeClassStudents = useMemo(() => {
    return scopedStudents.filter((s) => s.class === currentClass);
  }, [scopedStudents, currentClass]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeClassStudents;
    return activeClassStudents.filter(
      (s) =>
        s.nim.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
  }, [activeClassStudents, searchQuery]);

  if (!isOpen) return null;

  const showMessage = (text: string, type: "success" | "error") => {
    setMsg(text);
    setMsgType(type);
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMsg("");
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim: newNim, name: newName, studentClass: newClass || currentClass }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showMessage(`Mahasiswa ${newName} berhasil ditambahkan ke kelas ${data.data?.class || newClass}.`, "success");
        setNewNim("");
        setNewName("");
        onRefresh();
        setActiveTab("list");
      } else {
        showMessage(data.message || "Gagal menambahkan mahasiswa.", "error");
      }
    } catch {
      showMessage("Terjadi kesalahan jaringan.", "error");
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
        body: JSON.stringify({ csvText: bulkText, defaultClass: newClass || currentClass }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showMessage(`Berhasil mengimpor ${data.addedCount} mahasiswa baru.`, "success");
        setBulkText("");
        onRefresh();
        setActiveTab("list");
      } else {
        showMessage(data.message || "Gagal impor data.", "error");
      }
    } catch {
      showMessage("Terjadi kesalahan koneksi.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (nim: string, name: string) => {
    const ok = await confirmDialog({
      title: `Hapus mahasiswa ${name} (${nim})?`,
      message: "Mahasiswa dikeluarkan dari daftar. Yang sudah punya pengumpulan tidak dapat dihapus.",
      confirmLabel: "Hapus",
      danger: true,
    });
    if (!ok) return;
    setMsg("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(nim)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showMessage(data.message || "Gagal menghapus mahasiswa.", "error");
        return;
      }
      showMessage(`Mahasiswa ${name} berhasil dihapus.`, "success");
      if (editingNim === nim) setEditingNim("");
      onRefresh();
    } catch {
      showMessage("Terjadi kesalahan koneksi.", "error");
    }
  };

  const handleGeneratePins = async () => {
    if (!currentClass) return;
    setIsSubmitting(true);
    setMsg("");
    try {
      const res = await fetch("/api/students/pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ class: currentClass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showMessage(data.message || "Gagal membuat PIN.", "error");
        return;
      }
      if (data.data.length === 0) {
        showMessage(`Semua mahasiswa kelas ${currentClass} sudah punya PIN.`, "success");
        return;
      }
      setIssuedPins(data.data);
      onRefresh();
    } catch {
      showMessage("Terjadi kesalahan koneksi.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPin = async (std: Student) => {
    const ok = await confirmDialog({
      title: `Buat PIN baru untuk ${std.name} (${std.nim})?`,
      message: "PIN lama langsung tidak berlaku.",
      confirmLabel: "Buat PIN baru",
      danger: true,
    });
    if (!ok) return;
    setMsg("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(std.nim)}/reset-pin`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showMessage(data.message || "Gagal mereset PIN.", "error");
        return;
      }
      setIssuedPins([data.data]);
      onRefresh();
    } catch {
      showMessage("Terjadi kesalahan koneksi.", "error");
    }
  };

  const copyIssuedPins = async () => {
    if (!issuedPins) return;
    const text = issuedPins.map((r) => `${r.nim}\t${r.name}\t${r.class}\t${r.pin}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showMessage("Daftar PIN disalin ke clipboard.", "success");
    } catch {
      showMessage("Gagal menyalin. Gunakan Unduh CSV.", "error");
    }
  };

  const downloadIssuedPins = () => {
    if (!issuedPins) return;
    // Semua sel dikutip; sel berawalan = + - @ diawali ' agar tidak dieksekusi sebagai rumus oleh spreadsheet.
    const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const csv = ["NIM,Nama,Kelas,PIN", ...issuedPins.map((r) => [r.nim, r.name, r.class, r.pin].map(cell).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `PIN_${currentClass || "mahasiswa"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = (std: Student) => {
    setEditingNim(std.nim);
    setEditName(std.name);
    setEditClass(std.class);
    setEditEmail(std.email ?? "");
    setEditNotify(std.notifyEnabled ?? true);
    setMsg("");
  };

  const handleSaveEdit = async (nim: string) => {
    if (!editName.trim()) {
      showMessage("Nama mahasiswa wajib diisi.", "error");
      return;
    }
    setIsSubmitting(true);
    setMsg("");
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(nim)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          studentClass: (editClass || currentClass).trim(),
          email: editEmail.trim(),
          notifyEnabled: editNotify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showMessage(`Data mahasiswa ${nim} berhasil diperbarui.`, "success");
        setEditingNim("");
        onRefresh();
      } else {
        showMessage(data.message || "Gagal memperbarui mahasiswa.", "error");
      }
    } catch {
      showMessage("Terjadi kesalahan koneksi.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose} label="Kelola mahasiswa" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 relative max-h-[90vh] flex flex-col text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X size={20} />
        </button>

        {issuedPins && (
          <div className="absolute inset-0 z-10 bg-white rounded-3xl p-6 sm:p-8 flex flex-col gap-4">
            <div>
              <h3 className="font-display font-extrabold text-xl text-slate-900">PIN Mahasiswa Baru</h3>
              <p className="text-xs text-amber-700 mt-1 font-semibold">
                PIN hanya ditampilkan sekali. Salin atau unduh sekarang; setelah ditutup tidak bisa dilihat lagi
                (hanya bisa direset).
              </p>
            </div>
            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {issuedPins.map((r) => (
                <div key={r.nim} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{r.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {r.nim} - {r.class}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-base tracking-widest text-[#8a0b26]">{r.pin}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => void copyIssuedPins()}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Salin
              </button>
              <button
                type="button"
                onClick={downloadIssuedPins}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Unduh CSV
              </button>
              <button
                type="button"
                onClick={() => setIssuedPins(null)}
                className="px-4 py-2 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        )}

        <div>
          <h3 className="font-display font-extrabold text-xl text-slate-900">
            Kelola Master Data Mahasiswa
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih kelas terlebih dahulu, lalu kelola mahasiswa di kelas tersebut.
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
            Kelas Praktikum
          </p>
          <div className="flex gap-2 flex-wrap">
            {classes.length === 0 ? (
              <span className="text-xs text-slate-500">Belum ada kelas.</span>
            ) : (
              classes.map((cls) => {
                const isActive = currentClass === cls;
                const count = scopedStudents.filter((s) => s.class === cls).length;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => {
                      setActiveClass(cls);
                      setSearchQuery("");
                      setEditingNim("");
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-2 ${
                      isActive
                        ? "bg-[#8a0b26] border-[#8a0b26] text-white"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    <span>{cls}</span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                        isActive ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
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
          <div
            className={`p-3 rounded-xl border text-xs ${
              msgType === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            {msg}
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto pr-1">
          {activeTab === "list" && (
            <div className="space-y-3">
              {activeClassStudents.some((s) => !s.hasPin) && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <span className="text-amber-900">
                    {activeClassStudents.filter((s) => !s.hasPin).length} mahasiswa kelas {currentClass} belum punya PIN
                    (tanpa PIN, siapa pun yang tahu NIM-nya bisa bertindak atas nama mereka).
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleGeneratePins()}
                    disabled={isSubmitting}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    Buat PIN Massal
                  </button>
                </div>
              )}

              <div className="relative">
                <MagnifyingGlass
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Cari NIM atau nama di kelas ${currentClass || "-"}...`}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white"
                />
              </div>

              {activeClassStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Belum ada mahasiswa di kelas {currentClass || "ini"}.
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada mahasiswa yang cocok dengan pencarian &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredStudents.map((std, i) => (
                    <div key={std.nim} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      {editingNim === std.nim ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-mono text-slate-500 mb-1">
                              NIM
                            </label>
                            <input
                              type="text"
                              value={std.nim}
                              disabled
                              className="w-full bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-mono text-slate-500 mb-1">
                              NAMA LENGKAP
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#8a0b26]"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-mono text-slate-500 mb-1">
                              KELAS
                            </label>
                            <select
                              value={editClass}
                              onChange={(e) => setEditClass(e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#8a0b26]"
                            >
                              {[...new Set([...classes, editClass].filter(Boolean))].map((cls) => (
                                <option key={cls} value={cls}>
                                  {cls}
                                </option>
                              ))}
                            </select>
                          </div>
                          <label className="sm:col-span-2 block text-[10px] font-mono text-slate-500">
                            EMAIL NOTIFIKASI
                            <input
                              type="email"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              className="mt-1 w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#8a0b26]"
                            />
                          </label>
                          <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                            <input type="checkbox" checked={editNotify} onChange={(e) => setEditNotify(e.target.checked)} />
                            Kirim notifikasi
                          </label>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-slate-500 text-[11px] w-6 shrink-0">
                            {i + 1}.
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">{std.name}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {std.nim} - {std.class}{" "}
                              <span className={std.hasPin ? "text-emerald-600" : "text-amber-600"}>
                                {std.hasPin ? "PIN ada" : "belum ber-PIN"}
                              </span>
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        {editingNim === std.nim ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(std.nim)}
                              disabled={isSubmitting}
                              className="px-3 py-1.5 rounded-lg bg-[#8a0b26] hover:bg-[#70091f] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {isSubmitting ? "Menyimpan..." : "Simpan"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNim("")}
                              disabled={isSubmitting}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold cursor-pointer"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleResetPin(std)}
                              className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg hover:bg-amber-50 transition-colors cursor-pointer"
                              title={std.hasPin ? "Reset PIN" : "Buat PIN"}
                              aria-label={std.hasPin ? `Reset PIN ${std.name}` : `Buat PIN ${std.name}`}
                            >
                              <Key size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(std)}
                              className="p-1.5 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <PencilSimple size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(std.nim, std.name)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Hapus"
                            >
                              <Trash size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
                  {classes.length > 0 ? (
                    <select
                      value={newClass || currentClass}
                      onChange={(e) => setNewClass(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
                    >
                      {[...new Set([...classes, newClass].filter(Boolean))].map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      placeholder={currentClass}
                      value={newClass}
                      onChange={(e) => setNewClass(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
                    />
                  )}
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
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                Kelas default untuk baris tanpa kolom kelas:{" "}
                <span className="font-mono font-bold text-slate-800">
                  {newClass || currentClass || "-"}
                </span>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 font-mono">
                  PASTE DATA CSV ATAU TEKS (NIM, NAMA, KELAS)
                </label>
                <textarea
                  rows={6}
                  required
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={`108072600125, Daffa Alfarizi, ${currentClass}\n108072600126, Elsa Maharani, ${currentClass}`}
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
    </Modal>
  );
};
