import React, { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { notify } from "./dialogs";
import { Modal } from "./Modal";

interface GradeSnapshot {
  finalScore: number | null;
  isValidated?: boolean;
  status?: string;
  isLate?: boolean;
  unlocked?: boolean;
  answers?: { codeScore: number | null; explanationScore: number | null }[];
}

interface Entry {
  id: number;
  at: string;
  actor: string;
  action: string;
  channel: string | null;
  targetId: string;
  studentNim: string;
  before: GradeSnapshot | null;
  after: GradeSnapshot | null;
}

const ACTIONS: Record<string, string> = {
  validate: "Validasi",
  regrade: "Ubah nilai",
  on_time: "Tandai tepat waktu",
  unlock_resubmit: "Buka kunci",
  resubmit: "Kumpul ulang",
  quiz_bonus: "Bonus quiz",
  onsite_review: "Penilaian onsite",
};

function describe(s: GradeSnapshot | null) {
  if (!s) return "-";
  const parts = [`nilai ${s.finalScore ?? "-"}`];
  if (s.isValidated || s.status === "VALIDATED") parts.push("tervalidasi");
  if (s.isLate) parts.push("terlambat");
  if (s.unlocked) parts.push("kunci terbuka");
  if (s.answers) parts.push(`jawaban ${s.answers.map((a) => `${a.codeScore ?? "-"}/${a.explanationScore ?? "-"}`).join(", ")}`);
  return parts.join(", ");
}

export const AuditLogModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [nim, setNim] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ entries: Entry[]; hasMore: boolean }>({ entries: [], hasMore: false });

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), nim: nim.trim(), targetId: submissionId.trim() });
    const timer = setTimeout(async () => {
      try {
        const body = await (await fetch(`/api/audit?${params}`)).json();
        if (cancelled) return;
        if (body.success) setData(body.data);
        else notify(body.message || "Gagal memuat log.");
      } catch {
        if (!cancelled) notify("Terjadi kesalahan koneksi.");
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [nim, submissionId, page]);

  const field = "rounded-xl border border-slate-300 px-3 py-1.5 text-xs";
  const button = "px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-40";

  return (
    <Modal onClose={onClose} label="Log perubahan nilai" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white rounded-3xl border border-slate-200 p-6 space-y-4 text-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-lg text-slate-900">Log Perubahan Nilai</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Filter NIM" placeholder="NIM mahasiswa" value={nim} onChange={(e) => { setNim(e.target.value); setPage(1); }} className={field} />
          <input aria-label="Filter ID pengumpulan" placeholder="ID pengumpulan / percobaan" value={submissionId} onChange={(e) => { setSubmissionId(e.target.value); setPage(1); }} className={`${field} w-64`} />
        </div>
        <div className="overflow-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600">
                {["Waktu", "Pelaku", "Aksi", "NIM", "Pengumpulan", "Sebelum", "Sesudah"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.entries.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-600">Belum ada catatan.</td>
                </tr>
              )}
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(e.at).toLocaleString("id-ID")}</td>
                  <td className="px-3 py-2">{e.actor}</td>
                  <td className="px-3 py-2">
                    {ACTIONS[e.action] ?? e.action}
                    {e.channel && e.channel !== "web" ? ` via ${e.channel}` : ""}
                  </td>
                  <td className="px-3 py-2 font-mono">{e.studentNim}</td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => { setSubmissionId(e.targetId); setPage(1); }} className="font-mono underline cursor-pointer">
                      {e.targetId}
                    </button>
                  </td>
                  <td className="px-3 py-2">{describe(e.before)}</td>
                  <td className="px-3 py-2">{describe(e.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end items-center gap-3">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Lebih baru</button>
          <span className="text-xs font-mono">Halaman {page}</span>
          <button type="button" className={button} disabled={!data.hasMore} onClick={() => setPage(page + 1)}>Lebih lama</button>
        </div>
      </div>
    </Modal>
  );
};
