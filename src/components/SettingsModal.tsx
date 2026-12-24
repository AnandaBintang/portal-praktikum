import React, { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import type { AppSettings, ProdiType } from "../types/prodi";
import { notify } from "./dialogs";
import { Modal } from "./Modal";

interface Form {
  semester: string;
  prodi: Record<ProdiType, { name: string; classes: string }>;
}

const FIELD = "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-normal";

export const SettingsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [form, setForm] = useState<Form | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void fetch("/api/settings")
      .then((res) => res.json())
      .then((body: { data: AppSettings }) => {
        const { semester, prodi } = body.data;
        const asText = (id: ProdiType) => ({ name: prodi[id].name, classes: prodi[id].classes.join(", ") });
        setForm({ semester, prodi: { informatika: asText("informatika"), "bisnis-digital": asText("bisnis-digital") } });
      })
      .catch(() => notify("Terjadi kesalahan koneksi."));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setIsSaving(true);
    const prodi = Object.fromEntries(
      Object.entries(form.prodi).map(([id, p]) => [id, { name: p.name, classes: p.classes.split(",").map((c) => c.trim()).filter(Boolean) }])
    );
    try {
      const res = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ semester: form.semester, prodi }) });
      const body = await res.json();
      if (res.ok && body.success) {
        window.location.reload(); // semua daftar kelas dibaca ulang dari pengaturan baru
        return;
      }
      notify(body.message || "Gagal menyimpan pengaturan.");
    } catch {
      notify("Terjadi kesalahan koneksi.");
    }
    setIsSaving(false);
  };

  return (
    <Modal onClose={onClose} label="Pengaturan" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 p-6 space-y-4 text-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-lg text-slate-900">Pengaturan</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>
        {form && (
          <form onSubmit={save} className="space-y-4 text-xs font-semibold">
            <label className="block">
              Semester aktif
              <input required value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className={FIELD} />
            </label>
            {(Object.keys(form.prodi) as ProdiType[]).map((id) => {
              const update = (patch: Partial<Form["prodi"][ProdiType]>) => setForm({ ...form, prodi: { ...form.prodi, [id]: { ...form.prodi[id], ...patch } } });
              return (
                <fieldset key={id} className="space-y-2 border border-slate-200 rounded-xl p-3">
                  <legend className="px-1 font-mono">{id}</legend>
                  <label className="block">
                    Nama prodi
                    <input required value={form.prodi[id].name} onChange={(e) => update({ name: e.target.value })} className={FIELD} />
                  </label>
                  <label className="block">
                    Kelas (pisahkan dengan koma)
                    <input required value={form.prodi[id].classes} onChange={(e) => update({ classes: e.target.value })} className={FIELD} />
                  </label>
                </fieldset>
              );
            })}
            <p className="font-normal text-slate-600">Kelas yang masih dipakai mahasiswa, tugas, asesmen, atau akun staf tidak dapat dihapus.</p>
            <div className="flex justify-end">
              <button type="submit" disabled={isSaving} className="px-4 py-2 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                Simpan
              </button>
            </div>
          </form>
        )}
        <form method="post" action="/api/archive" className="border-t border-slate-100 pt-4 space-y-2 text-xs">
          <p className="text-slate-600">
            Arsip semester memuat seluruh data dan berkas, termasuk hash password. Simpan di tempat aman.
          </p>
          <button type="submit" className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 font-bold cursor-pointer">
            Unduh Arsip Semester
          </button>
        </form>
      </div>
    </Modal>
  );
};
