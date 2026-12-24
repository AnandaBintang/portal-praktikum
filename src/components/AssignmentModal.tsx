import { PRODI_CONFIGS, type ProdiType } from "../types/prodi";
import React, { useState, useEffect } from "react";
import { Modal } from "./Modal";
import { X, BookOpen, UploadSimple, FloppyDisk, Users } from "@phosphor-icons/react";

export interface AssignmentItem {
  id: string;
  week: number;
  title: string;
  course: string;
  prodi?: string;
  targetClasses?: string[];
  description: string;
  deadline: string;
  attachmentUrl?: string;
  totalSubmitted?: number;
  totalGraded?: number;
  totalStudents?: number;
  isGroupTask?: boolean;
}

interface AssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignment: AssignmentItem | null;
  onRefresh: () => void;
  currentProdi?: string;
  availableClasses?: string[];
}

export const AssignmentModal: React.FC<AssignmentModalProps> = ({
  isOpen,
  onClose,
  assignment,
  onRefresh,
  currentProdi = "informatika",
  availableClasses,
}) => {
  const [week, setWeek] = useState<number>(1);
  const [title, setTitle] = useState("");
  const [selectedProdi, setSelectedProdi] = useState(currentProdi);
  const course = selectedProdi === "bisnis-digital" ? "Basis Data" : "Algoritma Pemrograman 1";
  const [selectedTargetClasses, setSelectedTargetClasses] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzingFile, setIsAnalyzingFile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isGroupTask, setIsGroupTask] = useState(false);

  const classesList = availableClasses && availableClasses.length > 0
    ? availableClasses
    : PRODI_CONFIGS[currentProdi as ProdiType].classes;

  useEffect(() => {
    if (assignment) {
      setWeek(assignment.week);
      setTitle(assignment.title);
      setDescription(assignment.description);
      setSelectedProdi(assignment.prodi || currentProdi);
      setSelectedTargetClasses(
        assignment.targetClasses && assignment.targetClasses.length > 0
          ? assignment.targetClasses
          : classesList
      );
      setIsGroupTask(Boolean(assignment.isGroupTask));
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
      setDescription("");
      setSelectedProdi(currentProdi);
      setSelectedTargetClasses(classesList);
      setIsGroupTask(false);
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      const pad = (n: number) => String(n).padStart(2, "0");
      setDeadline(`${nextWeek.getFullYear()}-${pad(nextWeek.getMonth() + 1)}-${pad(nextWeek.getDate())}T23:59`);
    }
    setFile(null);
    setIsAnalyzingFile(false);
    setErrorMsg("");
  }, [assignment, isOpen, currentProdi]);

  if (!isOpen) return null;

  const handleFileSelect = async (selectedFile: File | null) => {
    setFile(selectedFile);
    if (selectedFile) {
      setIsAnalyzingFile(true);
      setErrorMsg("");
      try {
        const formData = new FormData();
        formData.append("attachment", selectedFile);
        formData.append("week", String(week));

        const res = await fetch("/api/assignments/generate-details", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();

        if (res.ok && data.success) {
          if (data.title && (!title || !title.trim())) {
            setTitle(data.title);
          }
          if (data.description && (!description || !description.trim())) {
            setDescription(data.description);
          }
        }
      } catch (err) {
        console.warn("Auto-generate details error:", err);
      } finally {
        setIsAnalyzingFile(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!deadline) {
      setErrorMsg("Batas waktu deadline wajib ditentukan!");
      return;
    }

    if (selectedTargetClasses.length === 0) {
      setErrorMsg("Pilih minimal satu kelas target untuk tugas ini!");
      return;
    }

    if (!file && !assignment?.attachmentUrl && (!title.trim() || !description.trim())) {
      setErrorMsg("Judul dan deskripsi wajib diisi jika tidak mengunggah berkas soal!");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("week", String(week));
      formData.append("title", title);
      formData.append("course", course);
      formData.append("prodi", selectedProdi);
      formData.append("targetClasses", JSON.stringify(selectedTargetClasses));
      formData.append("description", description);
      formData.append("deadline", new Date(deadline).toISOString());
      formData.append("isGroupTask", String(isGroupTask));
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
    <Modal onClose={onClose} label="Tugas pekanan" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          <X size={20} />
        </button>

        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="w-10 h-10 rounded-2xl bg-[#fdf2f4] text-[#8a0b26] flex items-center justify-center">
            <BookOpen size={22} weight="duotone" />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-lg text-slate-900">
              {assignment ? "Edit Tugas Pekanan (Week)" : "Buat Tugas Pekanan Baru"}
            </h3>
            <p className="text-xs text-slate-500">
              Pengaturan materi, soal mandiri, dan batas waktu pengumpulan mahasiswa.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                PEKAN KE- *
              </label>
              <input
                type="number"
                min={1}
                required
                value={week}
                onChange={(e) => setWeek(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono"
              />
            </div>
            <div className="col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                MATA KULIAH
              </label>
              <input
                type="text"
                readOnly
                value={course}
                title={`Mata kuliah praktikum: ${course}`}
                className="w-full bg-slate-100 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium cursor-not-allowed select-none"
              />
            </div>
          </div>

          {/* Target Kelas Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                TARGET KELAS PRAKTIKUM *
              </label>
              {classesList.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTargetClasses.length === classesList.length) {
                      setSelectedTargetClasses([]);
                    } else {
                      setSelectedTargetClasses([...classesList]);
                    }
                  }}
                  className="text-[10px] font-mono text-[#8a0b26] hover:underline cursor-pointer font-semibold"
                >
                  {selectedTargetClasses.length === classesList.length ? "Hapus Semua" : "Pilih Semua Kelas"}
                </button>
              )}
            </div>

            {classesList.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {classesList.map((cls) => {
                  const isChecked = selectedTargetClasses.includes(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => {
                        if (isChecked) {
                          setSelectedTargetClasses(selectedTargetClasses.filter((c) => c !== cls));
                        } else {
                          setSelectedTargetClasses([...selectedTargetClasses, cls]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-all cursor-pointer ${
                        isChecked
                          ? "bg-[#fdf2f4] border-[#8a0b26] text-[#8a0b26] ring-1 ring-[#8a0b26]/30"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      Kelas {cls}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 flex items-center justify-between">
                <span>Kelas Target: <strong>{classesList[0]}</strong></span>
                <span className="text-[10px] text-slate-500 font-sans">Single class</span>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 font-mono">
              BATAS WAKTU (DUE DATE & JAM) *
            </label>
            <input
              type="datetime-local"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] font-mono cursor-pointer"
            />
            <p className="text-[10px] text-slate-500 font-mono">
              Pengumpulan melebihi batas waktu akan otomatis dikenakan penalti -5 poin per hari.
            </p>
          </div>

          {/* Mode Pengumpulan: Individu / Kelompok */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer hover:border-slate-300 transition-colors select-none">
            <input
              type="checkbox"
              checked={isGroupTask}
              onChange={(e) => setIsGroupTask(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#8a0b26] focus:ring-[#8a0b26] cursor-pointer"
            />
            <span className="flex items-start gap-2">
              <Users size={18} weight="bold" className="text-[#8a0b26] shrink-0 mt-0.5" />
              <span>
                <span className="block text-xs font-bold text-slate-900">Tugas Kelompok</span>
                <span className="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Satu perwakilan upload untuk min 2 anggota sekelas. Satu nilai berlaku untuk semua anggota.
                </span>
              </span>
            </span>
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                LAMPIRAN BERKAS SOAL (PDF ATAU GAMBAR)
              </label>
              {isAnalyzingFile && (
                <span className="text-[10px] font-mono text-[#8a0b26] animate-pulse font-semibold">
                  Menganalisis berkas soal...
                </span>
              )}
            </div>

            <div className="relative border border-dashed border-slate-300 hover:border-[#8a0b26] rounded-xl p-4 text-center cursor-pointer transition-colors bg-slate-50">
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
              <div className="flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500">
                <UploadSimple size={20} className="text-[#8a0b26]" />
                <span className="font-semibold text-slate-800">
                  {file ? file.name : "Pilih atau seret berkas lampiran soal (PDF / Gambar)"}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  Maksimal 15 MB. Judul dan deskripsi otomatis terisi dari berkas ini.
                </span>
              </div>
            </div>
            {assignment?.attachmentUrl && !file && (
              <p className="text-[10px] text-slate-500 font-mono mt-1">
                Lampiran saat ini:{" "}
                <a href={assignment.attachmentUrl} target="_blank" rel="noreferrer" className="text-[#8a0b26] underline">
                  Unduh Berkas Lampiran
                </a>
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                JUDUL TUGAS PEKANAN
              </label>
              <span className="text-[10px] text-slate-500 font-mono">
                Otomatis di-generate dari berkas jika dikosongkan
              </span>
            </div>
            <input
              type="text"
              placeholder={`Contoh: Week ${week}: Luas Lingkaran & Konversi Suhu`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-slate-600 font-mono">
                DESKRIPSI & BUTIR SOAL TUGAS MANDIRI
              </label>
              <span className="text-[10px] text-slate-500 font-mono">
                Otomatis di-generate dari berkas jika dikosongkan
              </span>
            </div>
            <textarea
              rows={4}
              placeholder="Tuliskan petunjuk tugas, atau biarkan kosong untuk di-generate otomatis dari berkas soal..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isAnalyzingFile}
              className="px-6 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>
                {isSubmitting
                  ? "Menyimpan..."
                  : isAnalyzingFile
                  ? "Menganalisis Berkas..."
                  : "Simpan Tugas"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
