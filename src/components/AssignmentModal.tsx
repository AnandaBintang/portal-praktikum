import React, { useState, useEffect } from "react";
import { X, BookOpen, UploadSimple, FloppyDisk, CalendarBlank } from "@phosphor-icons/react";

export interface AssignmentItem {
  id: string;
  week: number;
  title: string;
  course: string;
  description: string;
  deadline: string;
  attachmentUrl?: string;
  totalSubmitted?: number;
  totalGraded?: number;
  totalStudents?: number;
}

interface AssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignment: AssignmentItem | null;
  onRefresh: () => void;
}

export const AssignmentModal: React.FC<AssignmentModalProps> = ({
  isOpen,
  onClose,
  assignment,
  onRefresh,
}) => {
  const [week, setWeek] = useState<number>(1);
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("Algoritma & Pemrograman 1");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (assignment) {
      setWeek(assignment.week);
      setTitle(assignment.title);
      setCourse(assignment.course || "Algoritma & Pemrograman 1");
      setDescription(assignment.description);
      // Format to datetime-local input YYYY-MM-DDTHH:mm
      try {
        const d = new Date(assignment.deadline);
        const pad = (n: number) => String(n).padStart(2, "0");
        const formatted = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        setDeadline(formatted);
      } catch {
        setDeadline("");
      }
    } else {
      setWeek(1);
      setTitle("");
      setCourse("Algoritma & Pemrograman 1");
      setDescription("");
      // Default deadline: 7 days from now at 23:59
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      const pad = (n: number) => String(n).padStart(2, "0");
      setDeadline(`${nextWeek.getFullYear()}-${pad(nextWeek.getMonth() + 1)}-${pad(nextWeek.getDate())}T23:59`);
    }
    setFile(null);
    setErrorMsg("");
  }, [assignment, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("week", String(week));
      formData.append("title", title);
      formData.append("course", course);
      formData.append("description", description);
      formData.append("deadline", new Date(deadline).toISOString());
      if (file) {
        formData.append("attachment", file);
      }

      const url = assignment ? `/api/assignments/${assignment.id}` : "/api/assignments";
      const method = assignment ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        body: formData,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        onRefresh();
        onClose();
      } else {
        setErrorMsg(data.message || "Gagal menyimpan tugas.");
      }
    } catch {
      setErrorMsg("Terjadi kegagalan jaringan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-[#0f172a] border border-[#334155] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#1e293b]"
        >
          <X size={20} />
        </button>

        <div className="flex items-center gap-3 border-b border-[#1e293b] pb-4">
          <div className="w-10 h-10 rounded-2xl bg-[#38bdf8]/10 text-[#38bdf8] flex items-center justify-center">
            <BookOpen size={22} weight="duotone" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-lg text-white">
              {assignment ? "Edit Modul Tugas Mingguan" : "Buat Modul Tugas Praktikum Baru"}
            </h3>
            <p className="text-xs text-slate-400">
              Pengaturan materi, soal mandiri, dan batas waktu pengumpulan mahasiswa.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-300 font-mono">
                PEKAN KE- *
              </label>
              <input
                type="number"
                min={1}
                required
                value={week}
                onChange={(e) => setWeek(Number(e.target.value))}
                className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#38bdf8] font-mono"
              />
            </div>
            <div className="col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-300 font-mono">
                MATA KULIAH *
              </label>
              <input
                type="text"
                required
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#38bdf8]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-300 font-mono">
              JUDUL MODUL TUGAS *
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: Modul 4: Array, Slice, & Map di Golang"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#38bdf8]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-300 font-mono">
              BATAS WAKTU (DUE DATE & JAM) *
            </label>
            <input
              type="datetime-local"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full bg-[#090d16] border border-[#334155] rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-[#38bdf8] font-mono cursor-pointer"
            />
            <p className="text-[10px] text-slate-500 font-mono">
              Mahasiswa yang mengumpulkan melewati waktu ini akan otomatis dikenakan penalti -5 poin/hari.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-300 font-mono">
              DESKRIPSI & BUTIR SOAL TUGAS MANDIRI *
            </label>
            <textarea
              rows={4}
              required
              placeholder="Tuliskan petunjuk tugas, spesifikasi kode Golang yang wajib dibuat, format laporan..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#090d16] border border-[#334155] rounded-xl p-3 text-xs text-slate-200 outline-none focus:border-[#38bdf8]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-300 font-mono">
              LAMPIRAN BERKAS SOAL (PDF ATAU GAMBAR)
            </label>
            <div className="relative border border-dashed border-[#334155] hover:border-[#38bdf8] rounded-xl p-4 text-center cursor-pointer transition-colors bg-[#090d16]">
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
              <div className="flex flex-col items-center justify-center gap-1.5 text-xs text-slate-400">
                <UploadSimple size={20} className="text-[#38bdf8]" />
                <span className="font-semibold text-white">
                  {file ? file.name : "Klik atau seret berkas soal ke sini (PDF / Gambar)"}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">Maksimal 15 MB</span>
              </div>
            </div>
            {assignment?.attachmentUrl && !file && (
              <p className="text-[10px] text-slate-400 font-mono mt-1">
                Lampiran saat ini:{" "}
                <a href={assignment.attachmentUrl} target="_blank" rel="noreferrer" className="text-[#38bdf8] underline">
                  Unduh Berkas Lampiran
                </a>
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[#1e293b]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#334155] text-slate-300 hover:bg-[#1e293b] text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{isSubmitting ? "Menyimpan..." : "Simpan Tugas"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
