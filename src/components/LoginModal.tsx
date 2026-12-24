import React, { useState } from "react";
import { Modal } from "./Modal";
import { Lock, User, X, ArrowRight } from "@phosphor-icons/react";

interface LoginUser {
  username: string;
  name: string;
  role: string;
  assignedClasses?: string[];
  prodi?: string[];
  mustChangePassword?: boolean;
}

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: LoginUser) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
}) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // Akun dengan password awal harus menggantinya sebelum masuk dashboard.
  const [pendingUser, setPendingUser] = useState<LoginUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  if (!isOpen) return null;

  // Tutup modal sekaligus hapus semua input sensitif dan langkah ganti password.
  const close = () => {
    setUsername("");
    setPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPendingUser(null);
    setErrorMsg("");
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        if (data.user.mustChangePassword) {
          setPendingUser(data.user);
        } else {
          onLoginSuccess(data.user);
          close();
        }
      } else {
        setErrorMsg(data.message || "Username atau password salah!");
      }
    } catch {
      setErrorMsg("Koneksi ke server gagal.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (newPassword !== confirmPassword) {
      setErrorMsg("Konfirmasi password baru tidak sama.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        onLoginSuccess(data.user);
        close();
      } else {
        setErrorMsg(data.message || "Gagal mengganti password.");
      }
    } catch {
      setErrorMsg("Koneksi ke server gagal.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal onClose={close} label="Login pengelola" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative text-slate-800">
        <button
          onClick={close}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X size={20} />
        </button>

        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#fdf2f4] border border-[#fecdd3] text-[#8a0b26] flex items-center justify-center mx-auto">
            <Lock size={24} weight="duotone" />
          </div>
          <h3 className="font-display font-extrabold text-lg text-slate-900">
            {pendingUser ? "Ganti Password" : "Login Asprak & Dosen"}
          </h3>
          <p className="text-xs text-slate-500">
            {pendingUser
              ? "Password awal harus diganti sebelum masuk ke dashboard (minimal 10 karakter)."
              : "Masuk untuk memantau pengumpulan tugas dan rekapitulasi nilai."}
          </p>
        </div>

        {pendingUser ? (
          <form onSubmit={handleChangePassword} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs">
                {errorMsg}
              </div>
            )}
            {[
              { label: "Password baru", value: newPassword, set: setNewPassword },
              { label: "Ulangi password baru", value: confirmPassword, set: setConfirmPassword },
            ].map((field) => (
              <div key={field.label} className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600 uppercase font-mono">
                  {field.label}
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
                />
              </div>
            ))}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? "Menyimpan..." : "Simpan Password & Masuk"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 uppercase font-mono">
                Username
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pl-10 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
                />
                <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 uppercase font-mono">
                Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pl-10 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
                />
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{isLoading ? "Memverifikasi..." : "Masuk ke Dashboard"}</span>
              <ArrowRight size={16} weight="bold" />
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
};
