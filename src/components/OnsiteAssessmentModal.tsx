import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Modal } from "./Modal";
import { FloppyDisk, Plus, Trash, X } from "@phosphor-icons/react";
import {
  formatOnsiteDateTime,
  ONSITE_LANGUAGES,
  ONSITE_MODE_LABELS,
  ONSITE_STATUS_LABELS,
  type OnsiteAssessment,
  type OnsiteMode,
  type OnsitePromptFormat,
  type OnsiteQuestion,
} from "../types/onsite";
import { PRODI_CONFIGS, type ProdiType } from "../types/prodi";
import { RichPromptEditor } from "./OnsitePrompt";
import { sanitizeRichHtml } from "../utils/sanitizeHtml";

interface OnsiteAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  assessment: OnsiteAssessment | null;
  currentProdi: ProdiType;
  availableClasses?: string[];
  onSaved: () => void;
}

interface QuestionDraft {
  prompt: string;
  promptFormat: OnsitePromptFormat;
  language: string;
  starterCode: string;
  points: number;
}

const EMPTY_QUESTION: QuestionDraft = {
  prompt: "",
  promptFormat: "rich",
  language: "go",
  starterCode: "",
  points: 10,
};

function toDeadlineInputValue(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function OnsiteAssessmentModal({
  isOpen,
  onClose,
  assessment,
  currentProdi,
  availableClasses,
  onSaved,
}: OnsiteAssessmentModalProps) {
  const classesList = useMemo(() => {
    const prodiClasses = PRODI_CONFIGS[currentProdi].classes;
    if (availableClasses && availableClasses.length > 0) {
      const filtered = availableClasses.filter((c) => prodiClasses.includes(c));
      if (filtered.length > 0) return filtered;
    }
    return prodiClasses;
  }, [availableClasses, currentProdi]);

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [mode, setMode] = useState<OnsiteMode>("onsite");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [deadlineInput, setDeadlineInput] = useState("");
  const [targetClasses, setTargetClasses] = useState<string[]>([]);
  const [questions, setQuestions] = useState<QuestionDraft[]>([{ ...EMPTY_QUESTION }]);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (assessment) {
      const nextMode: OnsiteMode = assessment.mode === "takehome" ? "takehome" : "onsite";
      setTitle(assessment.title);
      setInstructions(assessment.instructions || "");
      setMode(nextMode);
      setDurationMinutes(assessment.durationMinutes || 60);
      setDeadlineInput(nextMode === "takehome" ? toDeadlineInputValue(assessment.endsAt) : "");
      setTargetClasses(
        assessment.targetClasses.includes("*")
          ? classesList
          : assessment.targetClasses.filter((c) => classesList.includes(c))
      );
      setQuestions(
        assessment.questions.length > 0
          ? assessment.questions.map((q: OnsiteQuestion) => ({
              prompt: q.prompt,
              promptFormat: q.promptFormat === "rich" ? "rich" : "markdown",
              language: q.language,
              starterCode: q.starterCode || "",
              points: q.points,
            }))
          : [{ ...EMPTY_QUESTION }]
      );
    } else {
      setTitle("");
      setInstructions("");
      setMode("onsite");
      setDurationMinutes(60);
      setDeadlineInput("");
      setTargetClasses(classesList);
      setQuestions([{ ...EMPTY_QUESTION }]);
    }
    setErrorMsg("");
    setIsSubmitting(false);
  }, [assessment, isOpen, classesList]);

  if (!isOpen) return null;

  const metadataOnly = Boolean(assessment && assessment.status !== "DRAFT");
  const isDraftEdit = !metadataOnly;
  const canEditDeadline = Boolean(
    metadataOnly && assessment?.mode === "takehome" && assessment?.status === "LIVE"
  );
  const targetAssessmentId = assessment?.id || "";

  const toggleClass = (cls: string) => {
    setTargetClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  };

  const updateQuestion = (index: number, patch: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  };

  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Judul asesmen wajib diisi.");
      return;
    }
    if (metadataOnly) {
      if (canEditDeadline) {
        const deadlineDate = deadlineInput ? new Date(deadlineInput) : null;
        if (!deadlineDate || Number.isNaN(deadlineDate.getTime())) {
          setErrorMsg("Deadline take-home wajib diisi.");
          return;
        }
        if (deadlineDate.getTime() <= Date.now()) {
          setErrorMsg("Deadline take-home harus setelah waktu sekarang.");
          return;
        }
      }
      setIsSubmitting(true);
      setErrorMsg("");
      try {
        const res = await fetch(`/api/onsite/${targetAssessmentId}/metadata`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
                      title: title.trim(),
            instructions,
            ...(canEditDeadline
              ? { deadlineAt: new Date(deadlineInput).toISOString() }
              : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || "Gagal menyimpan metadata asesmen.");
        }
        onSaved();
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal menyimpan metadata asesmen."
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }
    if (targetClasses.length === 0) {
      setErrorMsg("Pilih minimal satu kelas target.");
      return;
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
      setErrorMsg("Durasi asesmen harus bilangan bulat 1 sampai 600 menit.");
      return;
    }
    if (mode === "takehome") {
      const deadlineDate = deadlineInput ? new Date(deadlineInput) : null;
      if (!deadlineDate || Number.isNaN(deadlineDate.getTime())) {
        setErrorMsg("Deadline take-home wajib diisi.");
        return;
      }
      if (deadlineDate.getTime() <= Date.now()) {
        setErrorMsg("Deadline take-home harus setelah waktu sekarang.");
        return;
      }
    }
    const hasPromptText = (q: QuestionDraft) =>
      q.promptFormat === "rich"
        ? sanitizeRichHtml(q.prompt).replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim().length > 0
        : q.prompt.trim().length > 0;
    if (questions.length === 0 || questions.some((q) => !hasPromptText(q))) {
      setErrorMsg("Setiap soal wajib memiliki teks soal.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg("");
    try {
      const payload = {
              title: title.trim(),
        instructions,
        prodi: currentProdi,
        targetClasses,
        mode,
        durationMinutes,
        ...(mode === "takehome"
          ? { deadlineAt: new Date(deadlineInput).toISOString() }
          : {}),
        questions: questions.map((q) => ({
          prompt:
            q.promptFormat === "rich"
              ? sanitizeRichHtml(q.prompt).trim()
              : q.prompt.trim(),
          promptFormat: q.promptFormat,
          language: q.language,
          starterCode: q.starterCode,
          points: q.points,
        })),
      };
      const res = await fetch(
        assessment ? `/api/onsite/${assessment.id}` : "/api/onsite",
        {
          method: assessment ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Gagal menyimpan asesmen.");
      }
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan asesmen.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose} label="Asesmen onsite" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white border border-slate-200 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">
              {metadataOnly ? "Kelola Asesmen" : "Asesmen Onsite"}
            </p>
            <h3 className="font-display font-extrabold text-lg text-slate-900">
              {!assessment
                ? "Asesmen Onsite Baru"
                : isDraftEdit
                  ? "Edit Draft Asesmen"
                  : "Edit Metadata Asesmen"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {errorMsg}
            </div>
          )}

          {isDraftEdit && (
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Mode Asesmen <span className="text-[#8a0b26]">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(["onsite", "takehome"] as const).map((option) => {
                  const selected = mode === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setMode(option)}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                        selected
                          ? "bg-[#fdf2f4] border-[#8a0b26]"
                          : "bg-slate-50 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <span
                        className={`block text-xs font-bold ${
                          selected ? "text-[#8a0b26]" : "text-slate-800"
                        }`}
                      >
                        {option === "onsite" ? "Onsite (live bersama)" : "Take-home (deadline)"}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                        {option === "onsite"
                          ? "Timer global mulai saat asesmen dimulai."
                          : "Mahasiswa bisa mulai kapan saja sebelum deadline."}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {metadataOnly && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5">
              <p className="text-xs font-bold text-slate-900">Metadata yang dapat diubah</p>
              <p>
                Judul dan instruksi selalu dapat diubah.{" "}
                {canEditDeadline
                  ? "Deadline take-home dapat diubah selama asesmen live."
                  : "Mode, kelas target, durasi, deadline, dan soal terkunci."}
              </p>
              <p className="font-mono text-slate-500">
                {ONSITE_MODE_LABELS[assessment?.mode || "onsite"]} ·{" "}
                {ONSITE_STATUS_LABELS[assessment?.status || "DRAFT"]} ·{" "}
                {assessment?.questions.length ?? 0} soal ·{" "}
                {assessment?.mode === "takehome"
                  ? `Deadline ${formatOnsiteDateTime(assessment.endsAt)}`
                  : `Durasi ${assessment?.durationMinutes ?? 0} menit`}
              </p>
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-4 ${
              (isDraftEdit ? mode === "takehome" : canEditDeadline)
                ? isDraftEdit
                  ? "sm:grid-cols-[1fr_150px_220px]"
                  : "sm:grid-cols-[1fr_220px]"
                : isDraftEdit
                  ? "sm:grid-cols-[1fr_180px]"
                  : ""
            }`}
          >
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Judul Asesmen <span className="text-[#8a0b26]">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Asesmen Onsite Alpro Week 4"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white"
              />
            </div>
            {isDraftEdit && (
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Durasi (menit) <span className="text-[#8a0b26]">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white font-mono"
                />
              </div>
            )}
            {(isDraftEdit ? mode === "takehome" : canEditDeadline) && (
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Deadline <span className="text-[#8a0b26]">*</span>
                </label>
                <input
                  type="datetime-local"
                  value={deadlineInput}
                  onChange={(e) => setDeadlineInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white font-mono"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-900 mb-1">
              Instruksi Asesmen
            </label>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              placeholder="Instruksi umum yang tampil untuk mahasiswa..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white leading-relaxed"
            />
          </div>

          {isDraftEdit && (
            <>
          <div>
            <label className="block text-xs font-bold text-slate-900 mb-1.5">
              Kelas Target ({PRODI_CONFIGS[currentProdi].name}){" "}
              <span className="text-[#8a0b26]">*</span>
            </label>
            <div className="flex gap-2 flex-wrap">
              {classesList.map((cls) => {
                const checked = targetClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => toggleClass(cls)}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-mono font-bold cursor-pointer transition-colors ${
                      checked
                        ? "bg-[#fdf2f4] border-[#8a0b26] text-[#8a0b26]"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {checked ? "✓ " : ""}
                    {cls}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Kode asesmen otomatis dibuat acak setelah draft disimpan.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">Daftar Soal</p>
                <p className="text-[11px] text-slate-500">
                  Setiap soal memiliki livecode editor dan textarea penjelasan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuestions((prev) => [...prev, { ...EMPTY_QUESTION }])}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                Tambah Soal
              </button>
            </div>

            {questions.map((q, index) => (
              <div
                key={index}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold text-slate-700">
                    Soal #{index + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveQuestion(index, -1)}
                      disabled={index === 0}
                      title="Naikkan urutan"
                      className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQuestion(index, 1)}
                      disabled={index === questions.length - 1}
                      title="Turunkan urutan"
                      className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== index))}
                      disabled={questions.length <= 1}
                      title="Hapus soal"
                      className="p-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Teks Soal
                    </label>
                    <div
                      className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
                      title="Konten tidak dikonversi otomatis saat mengganti format"
                    >
                      {(["rich", "markdown"] as const).map((format) => (
                        <button
                          key={format}
                          type="button"
                          onClick={() => updateQuestion(index, { promptFormat: format })}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                            q.promptFormat === format
                              ? "bg-[#8a0b26] text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {format === "rich" ? "Rich Editor" : "Markdown"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {q.promptFormat === "rich" ? (
                    <RichPromptEditor
                      value={q.prompt}
                      onChange={(value) => updateQuestion(index, { prompt: value })}
                      placeholder="Teks soal / instruksi untuk mahasiswa..."
                    />
                  ) : (
                    <textarea
                      value={q.prompt}
                      onChange={(e) => updateQuestion(index, { prompt: e.target.value })}
                      rows={4}
                      placeholder="Tulis teks soal dalam format Markdown..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] leading-relaxed font-mono"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_120px] gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Bahasa Editor
                    </label>
                    <select
                      value={q.language}
                      onChange={(e) => updateQuestion(index, { language: e.target.value })}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26]"
                    >
                      {ONSITE_LANGUAGES.map((lang) => (
                        <option key={lang.id} value={lang.id}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Poin / Bobot
                    </label>
                    <input
                      type="number"
                      min={0.1}
                      max={100}
                      step={0.1}
                      value={q.points}
                      onChange={(e) => updateQuestion(index, { points: Number(e.target.value) })}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#8a0b26] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Kode Awal (Starter Code)
                  </label>
                  <textarea
                    value={q.starterCode}
                    onChange={(e) => updateQuestion(index, { starterCode: e.target.value })}
                    rows={6}
                    spellCheck={false}
                    placeholder="Opsional: kode awal yang ditampilkan di editor mahasiswa..."
                    className="w-full bg-slate-900 text-slate-100 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-mono outline-none focus:border-[#8a0b26] leading-relaxed"
                  />
                </div>
              </div>
            ))}
          </div>
            </>
          )}

          <div className="sticky bottom-0 -mx-5 sm:-mx-7 -mb-5 sm:-mb-7 px-5 sm:px-7 py-4 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
            >
              <FloppyDisk size={15} weight="bold" />
              <span>
                {isSubmitting
                  ? "Menyimpan..."
                  : assessment
                    ? "Simpan Perubahan"
                    : "Simpan Draft"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
