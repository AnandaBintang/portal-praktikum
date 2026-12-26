import React, { useEffect, useState } from "react";
import { CheckCircle, Key, User } from "@phosphor-icons/react";

export interface VerifiedStudent {
  nim: string;
  name: string;
  class: string;
}

interface StudentIdentityFieldProps {
  nim: string;
  pin: string;
  onNimChange: (nim: string) => void;
  onPinChange: (pin: string) => void;
  /** PIN diganti lewat "Ganti PIN saya": simpan PIN baru tanpa membatalkan verifikasi. */
  onPinReplaced: (pin: string) => void;
  verified: VerifiedStudent | null;
  isVerifying: boolean;
  error: string;
  onVerify: () => void;
  disabled?: boolean;
}

/** NIM + PIN (kosong bila belum punya), diverifikasi server. Setelah terverifikasi: nama dan kelas tampil, dan PIN dapat diganti. */
export const StudentIdentityField: React.FC<StudentIdentityFieldProps> = ({
  nim,
  pin,
  onNimChange,
  onPinChange,
  onPinReplaced,
  verified,
  isVerifying,
  error,
  onVerify,
  disabled = false,
}) => {
  const [changing, setChanging] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [changeMsg, setChangeMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Verifikasi dibatalkan (NIM diganti atau form selesai): buang sisa form ganti PIN mahasiswa sebelumnya.
  useEffect(() => {
    if (verified) return;
    setChanging(false);
    setNewPin("");
    setConfirmPin("");
    setChangeMsg(null);
  }, [verified]);

  const canVerify = !disabled && !isVerifying && nim.trim() !== "";

  const inputClass =
    "w-full bg-white border border-slate-300 rounded-xl py-3 pl-9 pr-3 text-sm outline-none focus:border-[#8a0b26] focus:ring-2 focus:ring-[#8a0b26]/20 disabled:bg-slate-100 disabled:opacity-60";

  const changePin = async () => {
    if (newPin !== confirmPin) {
      setChangeMsg({ text: "Konfirmasi PIN baru tidak sama.", ok: false });
      return;
    }
    setIsSaving(true);
    setChangeMsg(null);
    try {
      const res = await fetch("/api/student/change-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim, pin, newPin }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        onPinReplaced(newPin);
        setNewPin("");
        setConfirmPin("");
        setChanging(false);
        setChangeMsg({ text: "PIN berhasil diganti.", ok: true });
      } else {
        setChangeMsg({ text: data.message || "Gagal mengganti PIN.", ok: false });
      }
    } catch {
      setChangeMsg({ text: "Terjadi gangguan koneksi.", ok: false });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
        <div className="relative">
          <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            inputMode="numeric"
            autoComplete="username"
            value={nim}
            disabled={disabled}
            onChange={(e) => onNimChange(e.target.value)}
            placeholder="NIM"
            aria-label="NIM"
            className={inputClass}
          />
        </div>
        <div className="relative">
          <Key size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="password"
            autoComplete="current-password"
            value={pin}
            disabled={disabled}
            onChange={(e) => onPinChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (canVerify) onVerify();
              }
            }}
            placeholder="PIN"
            aria-label="PIN"
            className={inputClass}
          />
        </div>
        <button
          type="button"
          onClick={onVerify}
          disabled={!canVerify}
          className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {isVerifying ? "Memeriksa..." : verified ? "Verifikasi Ulang" : "Verifikasi"}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-rose-600">
          {error}
        </p>
      )}

      {verified && (
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <CheckCircle size={20} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-bold text-emerald-950 truncate">{verified.name}</p>
            <p className="font-mono text-emerald-800">
              {verified.nim} ({verified.class})
            </p>
            {pin !== "" && (
              <button
                type="button"
                onClick={() => {
                  setChanging(!changing);
                  setChangeMsg(null);
                }}
                className="mt-1.5 text-[11px] font-semibold text-emerald-800 underline cursor-pointer"
              >
                {changing ? "Batal ganti PIN" : "Ganti PIN saya"}
              </button>
            )}
          </div>
        </div>
      )}

      {verified && changing && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
          <input
            type="password"
            autoComplete="new-password"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            placeholder="PIN baru (min 6 karakter)"
            aria-label="PIN baru"
            className={inputClass.replace("pl-9", "pl-3")}
          />
          <input
            type="password"
            autoComplete="new-password"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value)}
            placeholder="Ulangi PIN baru"
            aria-label="Ulangi PIN baru"
            className={inputClass.replace("pl-9", "pl-3")}
          />
          <button
            type="button"
            onClick={() => void changePin()}
            disabled={isSaving || !newPin}
            className="px-5 py-3 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {isSaving ? "Menyimpan..." : "Simpan PIN"}
          </button>
        </div>
      )}
      {changeMsg && (
        <p role="status" className={`text-xs ${changeMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>
          {changeMsg.text}
        </p>
      )}
    </div>
  );
};
