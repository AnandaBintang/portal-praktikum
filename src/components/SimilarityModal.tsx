import React, { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { notify } from "./dialogs";
import { Modal } from "./Modal";

interface Pair {
  score: number;
  sides: { id: string; nim: string; name: string; studentClass: string }[][];
}

export const SimilarityModal: React.FC<{ assignmentId: string; title: string; onClose: () => void }> = ({ assignmentId, title, onClose }) => {
  const [pairs, setPairs] = useState<Pair[] | null>(null);

  useEffect(() => {
    void fetch(`/api/assignments/${assignmentId}/similarity`)
      .then((res) => res.json())
      .then((body) => {
        if (body.success) setPairs(body.data);
        else notify(body.message || "Gagal memuat indikasi kemiripan.");
      })
      .catch(() => notify("Terjadi kesalahan koneksi."));
  }, [assignmentId]);

  return (
    <Modal onClose={onClose} label="Indikasi kemiripan" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-3xl border border-slate-200 p-6 space-y-4 text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-lg text-slate-900">Indikasi Kemiripan</h2>
            <p className="text-xs text-slate-600">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>
        <p className="text-xs text-slate-600 rounded-xl bg-amber-50 border border-amber-200 p-3">
          Sinyal untuk ditinjau, bukan bukti. Nilai dan status tidak diubah otomatis. Hanya laporan PDF berteks yang dibandingkan.
        </p>
        <ul className="overflow-auto divide-y divide-slate-100 text-xs">
          {pairs?.length === 0 && <li className="py-4 text-center text-slate-600">Tidak ada pasangan yang mirip.</li>}
          {pairs?.map((pair) => (
            <li key={`${pair.sides[0][0].id}-${pair.sides[1][0].id}`} className="py-3 flex items-center gap-3">
              <span className="font-mono font-bold text-base w-14 shrink-0">{Math.round(pair.score * 100)}%</span>
              <div className="grid grid-cols-2 gap-3 flex-1">
                {pair.sides.map((side) => (
                  <a key={side[0].id} href={`/api/submissions/${side[0].id}/file`} target="_blank" rel="noreferrer" className="underline">
                    {side.map((s) => `${s.name} (${s.nim}, ${s.studentClass})`).join(", ")}
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
};
