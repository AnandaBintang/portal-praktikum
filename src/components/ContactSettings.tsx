import React, { useState } from "react";

export interface Contact {
  email: string;
  notifyEnabled: boolean;
}

/** Pengaturan notifikasi milik mahasiswa; disimpan dengan PIN. */
export const ContactSettings: React.FC<{ nim: string; initial: Contact }> = ({ nim, initial }) => {
  const [email, setEmail] = useState(initial.email);
  const [notifyEnabled, setNotifyEnabled] = useState(initial.notifyEnabled);
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    try {
      const res = await fetch("/api/student/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim, pin, email, notifyEnabled }),
      });
      const body = await res.json();
      setMessage(res.ok && body.success ? "Pengaturan notifikasi disimpan." : body.message || "Gagal menyimpan.");
      if (res.ok) setPin("");
    } catch {
      setMessage("Terjadi kesalahan koneksi.");
    }
  };

  const field = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-800">Notifikasi email</summary>
      <form onSubmit={save} className="mt-3 flex flex-wrap items-center gap-2">
        <input type="email" aria-label="Email notifikasi" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} flex-1 min-w-[12rem]`} />
        <input type="password" aria-label="PIN untuk menyimpan" placeholder="PIN" autoComplete="current-password" required value={pin} onChange={(e) => setPin(e.target.value)} className={`${field} w-32`} />
        <label className="inline-flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={notifyEnabled} onChange={(e) => setNotifyEnabled(e.target.checked)} />
          Terima notifikasi
        </label>
        <button type="submit" className="rounded-xl bg-[#8a0b26] px-4 py-2 text-sm font-semibold text-white cursor-pointer">Simpan</button>
      </form>
      {message && <p role="status" className="mt-2 text-sm text-slate-700">{message}</p>}
    </details>
  );
};
