import React, { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { notify } from "./dialogs";
import { Modal } from "./Modal";

interface Channels {
  email: string;
  emailVerified: boolean;
  notifyEmail: boolean;
  emailAvailable: boolean;
  telegramLinked: boolean;
  notifyTelegram: boolean;
  telegramAvailable: boolean;
}

const FIELD = "rounded-xl border border-slate-300 px-3 py-2 text-xs";
const PRIMARY = "px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 bg-[#8a0b26] hover:bg-[#70091f] text-white";

/** Kanal validasi milik pengelola yang sedang login. */
export const NotificationSettingsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [channels, setChannels] = useState<Channels | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [telegramUrl, setTelegramUrl] = useState("");

  /** null bila gagal (pesan sudah ditampilkan). */
  const call = async <T = Channels,>(path: string, method = "GET", body?: unknown): Promise<T | null> => {
    setBusy(true);
    try {
      const res = await fetch(`/api/me/channels${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await res.json();
      if (res.ok && payload.success) {
        // Permintaan tautan Telegram mengembalikan { url }, bukan keadaan kanal.
        if (!payload.data.url) setChannels(payload.data);
        return payload.data;
      }
      notify(payload.message || "Permintaan gagal.");
    } catch {
      notify("Terjadi kesalahan koneksi.");
    } finally {
      setBusy(false);
    }
    return null;
  };

  useEffect(() => {
    void call("").then((data) => data && setEmail(data.email));
    // Penautan selesai di aplikasi Telegram; keadaan dibaca ulang saat pengguna kembali.
    const refresh = () => void call("");
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const linkTelegram = async () => {
    const data = await call<{ url: string }>("/telegram", "POST");
    if (data) setTelegramUrl(data.url);
  };

  const unlinkTelegram = async () => {
    if (await call("/telegram", "DELETE")) setTelegramUrl("");
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await call("/email", "POST", { email })) setCodeSentTo(email);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await call("/email/verify", "POST", { code })) {
      setCode("");
      setCodeSentTo("");
    }
  };

  const verified = channels?.emailVerified && channels.email.toLowerCase() === email.trim().toLowerCase();

  return (
    <Modal onClose={onClose} label="Notifikasi" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 p-6 space-y-4 text-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-lg text-slate-900">Notifikasi</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>
        <p className="text-xs text-slate-600">Draf Nilai laporan di kelas Anda dikirim ke kanal yang dicentang, dan bisa divalidasi dari sana.</p>

        {!channels ? (
          <p role="status" className="text-xs text-slate-600">Memuat...</p>
        ) : (
          <section aria-label="Email" className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                <input
                  type="checkbox"
                  checked={channels.notifyEmail}
                  disabled={busy || !channels.emailVerified}
                  onChange={(e) => void call("", "PUT", { notifyEmail: e.target.checked })}
                />
                Email
              </label>
              <span className={`text-xs font-semibold ${verified ? "text-emerald-700" : "text-slate-500"}`}>
                {verified ? "Terverifikasi" : "Belum terverifikasi"}
              </span>
            </div>
            {!channels.emailAvailable && <p className="text-xs text-amber-800">Pengiriman email belum dikonfigurasi di server.</p>}
            <form onSubmit={sendCode} className="flex flex-wrap gap-2">
              <input type="email" required aria-label="Alamat email" placeholder="Alamat email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${FIELD} flex-1 min-w-[12rem]`} />
              <button type="submit" disabled={busy || !channels.emailAvailable || Boolean(verified)} className={PRIMARY}>Kirim kode</button>
            </form>
            {codeSentTo && (
              <form onSubmit={verify} className="flex flex-wrap items-center gap-2">
                <p role="status" className="w-full text-xs text-slate-600">Kode 6 digit dikirim ke {codeSentTo}. Berlaku 15 menit.</p>
                <input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} aria-label="Kode verifikasi" placeholder="Kode" value={code} onChange={(e) => setCode(e.target.value)} className={`${FIELD} w-32 font-mono`} />
                <button type="submit" disabled={busy} className={PRIMARY}>Verifikasi</button>
              </form>
            )}
          </section>
        )}

        {channels && (
          <section aria-label="Telegram" className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                <input
                  type="checkbox"
                  checked={channels.notifyTelegram}
                  disabled={busy || !channels.telegramLinked}
                  onChange={(e) => void call("", "PUT", { notifyTelegram: e.target.checked })}
                />
                Telegram
              </label>
              <span className={`text-xs font-semibold ${channels.telegramLinked ? "text-emerald-700" : "text-slate-500"}`}>
                {channels.telegramLinked ? "Terhubung" : "Belum terhubung"}
              </span>
            </div>
            {!channels.telegramAvailable && <p className="text-xs text-amber-800">Telegram belum dikonfigurasi di server.</p>}
            {channels.telegramLinked ? (
              <button type="button" onClick={unlinkTelegram} disabled={busy} className="px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700">
                Putuskan Telegram
              </button>
            ) : telegramUrl ? (
              <p className="text-xs text-slate-600">
                <a href={telegramUrl} target="_blank" rel="noreferrer" className="font-bold text-[#8a0b26] underline">Buka Telegram</a>, lalu tekan
                Start. Tautan berlaku 15 menit.
              </p>
            ) : (
              <button type="button" onClick={linkTelegram} disabled={busy || !channels.telegramAvailable} className={PRIMARY}>
                Hubungkan ke Telegram
              </button>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
};
