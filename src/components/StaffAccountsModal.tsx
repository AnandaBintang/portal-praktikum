import React, { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { PRODI_CONFIGS } from "../types/prodi";
import { confirmDialog, notify } from "./dialogs";
import { Modal } from "./Modal";

interface Account {
  id: string;
  username: string;
  name: string;
  role: string;
  prodi: string[] | null;
  assignedClasses: string[];
  email: string;
  active: boolean;
  mustChangePassword: boolean;
}

const EMPTY: Account = { id: "", username: "", name: "", role: "asprak", prodi: [], assignedClasses: [], email: "", active: true, mustChangePassword: true };
const PRODI = Object.values(PRODI_CONFIGS);
const FIELD = "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-normal";
const BUTTON = "px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50";

export const StaffAccountsModal: React.FC<{ currentUsername: string; onClose: () => void }> = ({ currentUsername, onClose }) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [draft, setDraft] = useState<Account>(EMPTY);
  const [issued, setIssued] = useState<{ username: string; password: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const classOptions = ["*", ...PRODI.flatMap((p) => p.classes)];

  /** null bila gagal (pesan sudah ditampilkan). */
  const call = async <T,>(url: string, method = "GET", body?: unknown): Promise<T | null> => {
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const payload = await res.json();
      if (res.ok && payload.success) return payload.data as T;
      notify(payload.message || "Permintaan gagal.");
    } catch {
      notify("Terjadi kesalahan koneksi.");
    }
    return null;
  };

  const reload = async () => setAccounts((await call<Account[]>("/api/users")) ?? []);
  useEffect(() => {
    void reload();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    if (draft.id) {
      if (await call(`/api/users/${draft.id}`, "PUT", draft)) setDraft(EMPTY);
    } else {
      const created = await call<{ user: Account; password: string }>("/api/users", "POST", draft);
      if (created) {
        setIssued({ username: created.user.username, password: created.password });
        setDraft(EMPTY);
      }
    }
    await reload();
    setIsSaving(false);
  };

  const resetPassword = async (account: Account) => {
    const ok = await confirmDialog({
      title: `Reset password ${account.username}?`,
      message: "Semua sesinya berakhir dan ia wajib mengganti password saat login berikutnya.",
      confirmLabel: "Reset password",
      danger: true,
    });
    if (!ok) return;
    const data = await call<{ password: string }>(`/api/users/${account.id}/reset-password`, "POST");
    if (data) setIssued({ username: account.username, password: data.password });
    await reload();
  };

  const toggle = (key: "prodi" | "assignedClasses", value: string) => {
    const list = draft[key] ?? [];
    setDraft({ ...draft, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };

  return (
    <Modal onClose={onClose} label="Akun staf" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 p-6 space-y-5 text-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-lg text-slate-900">Akun Staf</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>

        {issued && (
          <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            Password awal <strong>{issued.username}</strong>: <code className="font-mono font-bold select-all">{issued.password}</code>
            <br />
            Hanya ditampilkan sekali. Serahkan langsung kepada pemiliknya.
          </div>
        )}

        <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
              <span>
                <strong>{a.name}</strong> <span className="font-mono text-slate-600">{a.username}</span> · {a.role} ·{" "}
                {a.assignedClasses.includes("*") ? "semua kelas" : a.assignedClasses.join(", ")}
                {!a.active && <span className="ml-2 font-bold text-rose-700">Nonaktif</span>}
              </span>
              <span className="flex gap-1.5">
                <button type="button" onClick={() => setDraft({ ...a, prodi: a.prodi ?? [] })} className={`${BUTTON} bg-slate-100 hover:bg-slate-200 text-slate-700`}>
                  Ubah
                </button>
                <button type="button" onClick={() => resetPassword(a)} disabled={a.username === currentUsername} className={`${BUTTON} bg-amber-50 hover:bg-amber-100 text-amber-800`}>
                  Reset password
                </button>
              </span>
            </li>
          ))}
        </ul>

        <form onSubmit={save} className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-bold text-slate-900">{draft.id ? `Ubah ${draft.username}` : "Akun baru"}</h3>
          <div className="grid sm:grid-cols-3 gap-3 text-xs font-semibold">
            <label>
              Username
              <input required disabled={Boolean(draft.id)} value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} className={FIELD} />
            </label>
            <label>
              Nama
              <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={FIELD} />
            </label>
            <label>
              Peran
              <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })} className={FIELD}>
                <option value="asprak">Asprak</option>
                <option value="dosen">Dosen</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold">
            Email notifikasi (opsional)
            <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className={FIELD} />
          </label>
          <fieldset className="text-xs">
            <legend className="font-semibold">Prodi</legend>
            {PRODI.map((p) => (
              <label key={p.id} className="mr-4 inline-flex items-center gap-1.5">
                <input type="checkbox" checked={(draft.prodi ?? []).includes(p.id)} onChange={() => toggle("prodi", p.id)} />
                {p.name}
              </label>
            ))}
          </fieldset>
          <fieldset className="text-xs">
            <legend className="font-semibold">Kelas yang diampu</legend>
            {classOptions.map((c) => (
              <label key={c} className="mr-4 inline-flex items-center gap-1.5">
                <input type="checkbox" checked={draft.assignedClasses.includes(c)} onChange={() => toggle("assignedClasses", c)} />
                {c === "*" ? "Semua kelas" : c}
              </label>
            ))}
          </fieldset>
          {draft.id && (
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
              Akun aktif
            </label>
          )}
          <div className="flex justify-end gap-2">
            {draft.id && (
              <button type="button" onClick={() => setDraft(EMPTY)} className={`${BUTTON} bg-slate-100 hover:bg-slate-200 text-slate-700`}>
                Batal
              </button>
            )}
            <button type="submit" disabled={isSaving} className={`${BUTTON} bg-[#8a0b26] hover:bg-[#70091f] text-white`}>
              {draft.id ? "Simpan perubahan" : "Buat akun"}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
