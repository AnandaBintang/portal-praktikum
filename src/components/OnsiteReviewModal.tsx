import { useEffect, useMemo, useState } from "react";
import {
  CaretDown,
  CaretRight,
  CheckCircle,
  FloppyDisk,
  ShieldWarning,
  X,
} from "@phosphor-icons/react";
import {
  ATTEMPT_STATUS_LABELS,
  ONSITE_OUTPUT_STATUS_LABELS,
  formatIntegrityEventLabel,
  formatIntegrityReasons,
  formatOnsiteDateTime,
  formatOnsiteDateTimeDetail,
  isSuspiciousIntegrityEvent,
  type OnsiteAnswer,
  type OnsiteAssessment,
  type OnsiteAttempt,
  type OnsiteQuestion,
} from "../types/onsite";
import { OnsitePrompt } from "./OnsitePrompt";

interface ReviewDetail {
  assessment: Pick<
    OnsiteAssessment,
    "id" | "title" | "instructions" | "prodi" | "durationMinutes" | "startedAt" | "endsAt" | "status"
  >;
  attempt: OnsiteAttempt;
  questions: OnsiteQuestion[];
  answers: OnsiteAnswer[];
}

interface ScoreDraft {
  codeScore: string;
  explanationScore: string;
  feedback: string;
}

interface OnsiteReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  assessmentId: string;
  actor: string;
  attemptSummary: OnsiteAttempt | null;
  onSaved: () => void;
}

export function OnsiteReviewModal({
  isOpen,
  onClose,
  assessmentId,
  actor,
  attemptSummary,
  onSaved,
}: OnsiteReviewModalProps) {
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [scores, setScores] = useState<Record<string, ScoreDraft>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [eventsOpen, setEventsOpen] = useState(true);
  const [selectedEventIndex, setSelectedEventIndex] = useState<number | null>(null);

  const attemptId = attemptSummary?.id || "";

  useEffect(() => {
    if (!isOpen || !attemptId) return;
    let cancelled = false;
    setIsLoading(true);
    setErrorMsg("");
    setSuccessMsg("");
    setDetail(null);
    setEventsOpen(true);
    setSelectedEventIndex(null);
    fetch(
      `/api/onsite/${assessmentId}/attempts/${attemptId}?actor=${encodeURIComponent(actor)}`
    )
      .then(async (res) => {
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(payload.message || "Gagal memuat percobaan.");
        }
        return payload.data as ReviewDetail;
      })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        const next: Record<string, ScoreDraft> = {};
        for (const a of data.answers) {
          next[a.id] = {
            codeScore: a.codeScore === null || a.codeScore === undefined ? "" : String(a.codeScore),
            explanationScore:
              a.explanationScore === null || a.explanationScore === undefined
                ? ""
                : String(a.explanationScore),
            feedback: a.feedback || "",
          };
        }
        setScores(next);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : "Gagal memuat percobaan.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, assessmentId, attemptId, actor]);

  const finalPreview = useMemo(() => {
    if (!detail) return null;
    let weighted = 0;
    let totalPoints = 0;
    for (const q of detail.questions) {
      const answer = detail.answers.find((a) => a.questionId === q.id);
      if (!answer) return null;
      const draft = scores[answer.id];
      if (!draft) return null;
      if (draft.codeScore === "" || draft.explanationScore === "") return null;
      const code = Number(draft.codeScore);
      const explanation = Number(draft.explanationScore);
      if (!Number.isFinite(code) || !Number.isFinite(explanation)) return null;
      if (code < 0 || code > 100 || explanation < 0 || explanation > 100) return null;
      weighted += ((code + explanation) / 2) * q.points;
      totalPoints += q.points;
    }
    if (totalPoints <= 0) return 0;
    return Math.round((weighted / totalPoints) * 10) / 10;
  }, [detail, scores]);

  if (!isOpen || !attemptSummary) return null;

  const updateScore = (answerId: string, patch: Partial<ScoreDraft>) => {
    setScores((prev) => ({
      ...prev,
      [answerId]: { ...(prev[answerId] || { codeScore: "", explanationScore: "", feedback: "" }), ...patch },
    }));
  };

  const saveReview = async (validate: boolean) => {
    if (!detail) return;
    if (validate) {
      for (const a of detail.answers) {
        const draft = scores[a.id];
        if (!draft || draft.codeScore === "" || draft.explanationScore === "") {
          setErrorMsg("Isi skor kode dan skor penjelasan untuk semua soal sebelum validasi.");
          return;
        }
        for (const value of [draft.codeScore, draft.explanationScore]) {
          const n = Number(value);
          if (!Number.isFinite(n) || n < 0 || n > 100) {
            setErrorMsg("Skor harus berada di rentang 0-100.");
            return;
          }
        }
      }
    }

    const answersPayload = detail.answers.map((a) => {
      const draft = scores[a.id] || { codeScore: "", explanationScore: "", feedback: "" };
      return {
        id: a.id,
        codeScore: draft.codeScore === "" ? null : Number(draft.codeScore),
        explanationScore: draft.explanationScore === "" ? null : Number(draft.explanationScore),
        feedback: draft.feedback,
      };
    });

    setIsSaving(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await fetch(
        `/api/onsite/${assessmentId}/attempts/${detail.attempt.id}/review`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actor, validate, answers: answersPayload }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || "Gagal menyimpan penilaian.");
      }
      setDetail(payload.data as ReviewDetail);
      setSuccessMsg(payload.message || "Penilaian tersimpan.");
      onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan penilaian.");
    } finally {
      setIsSaving(false);
    }
  };

  const events = detail?.attempt.integrityEvents || [];
  const suspiciousCount = events.filter(isSuspiciousIntegrityEvent).length;
  const selectedEvent =
    selectedEventIndex !== null ? events[selectedEventIndex] || null : null;
  const selectedQuestionIndex = selectedEvent?.questionId
    ? detail?.questions.findIndex((q) => q.id === selectedEvent.questionId) ?? -1
    : -1;
  const selectedFieldLabel =
    selectedEvent?.field === "code"
      ? "Kode"
      : selectedEvent?.field === "explanation"
        ? "Penjelasan"
        : "-";
  const selectedIsInputEvent = Boolean(
    selectedEvent &&
      [
        "code_paste",
        "explanation_paste",
        "code_rapid_insert",
        "explanation_rapid_insert",
      ].includes(selectedEvent.type)
  );
  const selectedLineLabel = selectedEvent?.lineStart
    ? selectedEvent.lineEnd && selectedEvent.lineEnd > selectedEvent.lineStart
      ? `Baris ${selectedEvent.lineStart}–${selectedEvent.lineEnd}`
      : `Baris ${selectedEvent.lineStart}`
    : "Tidak tercatat";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-xs">
      <div className="w-full max-w-5xl max-h-[92vh] bg-white border border-slate-200 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">
              Review Percobaan Asesmen
            </p>
            <h3 className="font-display font-extrabold text-lg text-slate-900 truncate">
              {attemptSummary.studentName}{" "}
              <span className="font-mono text-xs font-semibold text-slate-500">
                ({attemptSummary.studentNim} · {attemptSummary.studentClass})
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
          {isLoading && (
            <div className="py-12 text-center text-xs text-slate-500">
              Memuat jawaban mahasiswa...
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
              <CheckCircle size={16} weight="fill" />
              <span>{successMsg}</span>
            </div>
          )}

          {detail && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-xs space-y-1">
                  <p className="font-bold text-slate-900">{detail.assessment.title}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    Mulai {formatOnsiteDateTime(detail.attempt.startedAt)} · Submit{" "}
                    {formatOnsiteDateTime(detail.attempt.submittedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                      detail.attempt.status === "VALIDATED"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                    }`}
                  >
                    {ATTEMPT_STATUS_LABELS[detail.attempt.status] || detail.attempt.status}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-white border border-slate-200 text-slate-700">
                    Pratinjau Nilai: {finalPreview === null ? "-" : finalPreview}
                  </span>
                </div>
              </div>

              {detail.attempt.status === "VALIDATED" && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-800 font-mono">
                  Divalidasi oleh {detail.attempt.validatedBy || "pengelola"} pada{" "}
                  {formatOnsiteDateTime(detail.attempt.validatedAt)} · Nilai akhir{" "}
                  <strong>{detail.attempt.finalScore ?? "-"}</strong>
                </div>
              )}

              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  events.length > 0
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-slate-50 border-slate-200 text-slate-600"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setEventsOpen((open) => !open)}
                  aria-expanded={eventsOpen}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2 flex-wrap text-xs font-bold">
                    <ShieldWarning size={16} weight="fill" />
                    <span>Event Integritas ({events.length})</span>
                    {suspiciousCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-mono">
                        Perlu ditinjau ({suspiciousCount})
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold shrink-0">
                    {eventsOpen ? "Sembunyikan" : "Tampilkan"}
                    {eventsOpen ? <CaretDown size={13} weight="bold" /> : <CaretRight size={13} weight="bold" />}
                  </span>
                </button>
                {eventsOpen &&
                  (events.length === 0 ? (
                    <p className="text-[11px]">Belum ada event integritas.</p>
                  ) : (
                    <>
                      <p className="text-[10px] text-amber-800/80">
                        Klik salah satu event untuk melihat detailnya.
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {events.map((ev, idx) => {
                          const questionIndex = ev.questionId
                            ? detail.questions.findIndex((q) => q.id === ev.questionId)
                            : -1;
                          const isSelected = selectedEventIndex === idx;
                          return (
                            <button
                              key={`${ev.at}-${idx}`}
                              type="button"
                              onClick={() =>
                                setSelectedEventIndex((current) =>
                                  current === idx ? null : idx
                                )
                              }
                              aria-expanded={isSelected}
                              className={`px-2 py-1 rounded-lg border text-[10px] font-mono whitespace-normal text-left cursor-pointer transition-colors ${
                                isSelected
                                  ? "bg-white border-amber-400 ring-2 ring-amber-300 text-amber-950"
                                  : "bg-white/70 border-amber-200 hover:bg-white text-amber-900"
                              }`}
                            >
                              {formatIntegrityEventLabel(
                                ev,
                                questionIndex >= 0 ? questionIndex + 1 : undefined
                              )}{" "}
                              · {formatOnsiteDateTime(ev.at)}
                            </button>
                          );
                        })}
                      </div>
                      {selectedEvent && (
                        <div className="rounded-xl border border-amber-200 bg-white/80 p-3 space-y-2 text-[11px]">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">
                                {formatIntegrityEventLabel(
                                  selectedEvent,
                                  selectedQuestionIndex >= 0
                                    ? selectedQuestionIndex + 1
                                    : undefined
                                )}
                              </p>
                              <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                Detail event integritas
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedEventIndex(null)}
                              className="p-1 rounded-lg hover:bg-amber-100 text-amber-700 cursor-pointer"
                              aria-label="Tutup detail event"
                            >
                              <X size={14} />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                            <div>
                              <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                Waktu
                              </p>
                              <p className="text-slate-800">
                                {formatOnsiteDateTimeDetail(selectedEvent.at)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                Soal
                              </p>
                              <p className="text-slate-800">
                                {selectedQuestionIndex >= 0
                                  ? `Soal #${selectedQuestionIndex + 1}`
                                  : "Tidak tercatat (event lama)"}
                              </p>
                            </div>
                            {selectedIsInputEvent && (
                              <>
                                <div>
                                  <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                    Field
                                  </p>
                                  <p className="text-slate-800">{selectedFieldLabel}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                    Baris
                                  </p>
                                  <p className="text-slate-800">{selectedLineLabel}</p>
                                </div>
                                {selectedEvent.type.endsWith("_paste") ? (
                                  <div>
                                    <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                      Jumlah Paste
                                    </p>
                                    <p className="text-slate-800">
                                      {selectedEvent.chars ?? 0} karakter
                                    </p>
                                  </div>
                                ) : (
                                  <>
                                    <div>
                                      <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                        Lonjakan Input
                                      </p>
                                      <p className="text-slate-800">
                                        +{selectedEvent.addedChars ?? 0} karakter /{" "}
                                        {selectedEvent.windowMs ?? 0} ms
                                        {selectedEvent.source === "server"
                                          ? " (terdeteksi server)"
                                          : ""}
                                      </p>
                                    </div>
                                  </>
                                )}
                              </>
                            )}
                            {selectedEvent.type === "explanation_style_flag" && (
                              <>
                                <div>
                                  <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                    Skor Heuristik
                                  </p>
                                  <p className="text-slate-800">
                                    {selectedEvent.score ?? 0}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                    Alasan
                                  </p>
                                  <p className="text-slate-800">
                                    {formatIntegrityReasons(selectedEvent.reasons) || "-"}
                                  </p>
                                </div>
                              </>
                            )}
                          </div>
                          {selectedIsInputEvent && (
                            <div>
                              <p className="text-[10px] font-mono uppercase tracking-wide text-slate-500">
                                Cuplikan teks
                              </p>
                              {selectedEvent.snippet ? (
                                <>
                                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 text-slate-100 px-3 py-2 text-[11px] font-mono">
                                    {selectedEvent.snippet}
                                  </pre>
                                  {(selectedEvent.chars ?? selectedEvent.addedChars ?? 0) >
                                    selectedEvent.snippet.length && (
                                    <p className="mt-1 text-[10px] text-slate-500">
                                      Cuplikan dipotong; total{" "}
                                      {selectedEvent.chars ?? selectedEvent.addedChars}{" "}
                                      karakter.
                                    </p>
                                  )}
                                </>
                              ) : (
                                <p className="text-slate-500 mt-0.5">
                                  Cuplikan teks tidak tersedia untuk event ini.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ))}
              </div>

              <div className="space-y-4">
                {detail.questions.map((q, index) => {
                  const answer = detail.answers.find((a) => a.questionId === q.id);
                  const draft = answer
                    ? scores[answer.id] || { codeScore: "", explanationScore: "", feedback: "" }
                    : null;
                  const codeVal = draft?.codeScore ?? "";
                  const expVal = draft?.explanationScore ?? "";
                  const qScore =
                    codeVal !== "" && expVal !== "" && Number.isFinite(Number(codeVal)) && Number.isFinite(Number(expVal))
                      ? Math.round(((Number(codeVal) + Number(expVal)) / 2) * 10) / 10
                      : null;
                  const ioRows = answer
                    ? [
                        { label: "Input yang diharapkan", value: answer.expectedInput },
                        { label: "Output yang diharapkan", value: answer.expectedOutput },
                        { label: "Output aktual / error kompilasi", value: answer.actualOutput },
                      ].filter((row) => row.value !== null && row.value !== undefined && row.value !== "")
                    : [];
                  return (
                    <div
                      key={q.id}
                      className="border border-slate-200 rounded-2xl bg-white overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Soal #{index + 1}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono">
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            {q.language}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            {q.points} poin
                          </span>
                          {qScore !== null && (
                            <span className="px-2 py-0.5 rounded bg-[#fdf2f4] border border-[#fecdd3] text-[#8a0b26] font-bold">
                              Skor soal: {qScore}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        <OnsitePrompt
                          prompt={q.prompt}
                          format={q.promptFormat}
                          className="text-xs text-slate-800 leading-relaxed"
                        />

                        {answer && (answer.outputStatus || q.language === "go") && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[10px] font-mono font-bold text-slate-500">
                                AUTO-GRADE KODE
                              </p>
                              {answer.outputStatus && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                                    answer.outputStatus === "MATCH"
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                      : answer.outputStatus === "UNSUPPORTED"
                                      ? "bg-slate-100 border-slate-300 text-slate-600"
                                      : "bg-rose-50 border-rose-200 text-rose-700"
                                  }`}
                                >
                                  {ONSITE_OUTPUT_STATUS_LABELS[answer.outputStatus] ||
                                    answer.outputStatus}
                                </span>
                              )}
                            </div>
                            {!answer.outputStatus ? (
                              <p className="text-xs text-slate-500">
                                Auto-grade kode belum berjalan atau gagal. Skor kode tetap dapat diisi manual.
                              </p>
                            ) : (
                              <>
                                {answer.autoGradeNote && (
                                  <div>
                                    <p className="text-[10px] font-mono text-slate-500 mb-1">
                                      CATATAN AUTO-GRADE
                                    </p>
                                    <p className="bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-800 whitespace-pre-wrap break-words">
                                      {answer.autoGradeNote}
                                    </p>
                                  </div>
                                )}
                                {answer.outputStatus === "UNSUPPORTED" && !answer.autoGradeNote && (
                                  <p className="text-xs text-slate-500">
                                    Auto-grade kode tidak tersedia untuk jawaban ini.
                                  </p>
                                )}
                                {ioRows.length > 0 && (
                                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                                    {ioRows.map((row) => (
                                      <div key={row.label}>
                                        <p className="text-[10px] font-mono text-slate-500 mb-1">
                                          {row.label.toUpperCase()}
                                        </p>
                                        <pre className="bg-white border border-slate-200 rounded-lg p-2 text-[11px] font-mono text-slate-800 overflow-auto max-h-32 whitespace-pre-wrap break-words">
                                          {row.value}
                                        </pre>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          <div>
                            <p className="text-[10px] font-mono font-bold text-slate-500 mb-1">
                              KODE MAHASISWA
                            </p>
                            <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] font-mono overflow-auto max-h-64 whitespace-pre">
                              {answer?.code || "(tidak ada kode)"}
                            </pre>
                          </div>
                          <div>
                            <p className="text-[10px] font-mono font-bold text-slate-500 mb-1">
                              PENJELASAN MAHASISWA
                            </p>
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 overflow-auto max-h-64 whitespace-pre-wrap leading-relaxed">
                              {answer?.explanation || "(tidak ada penjelasan)"}
                            </div>
                          </div>
                        </div>

                        {answer && draft && (
                          <div className="grid grid-cols-1 sm:grid-cols-[130px_130px_1fr] gap-3 pt-2 border-t border-slate-100">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Skor Kode (0-100)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.5}
                                value={draft.codeScore}
                                onChange={(e) =>
                                  updateScore(answer.id, { codeScore: e.target.value })
                                }
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-[#8a0b26] focus:bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Skor Penjelasan
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.5}
                                value={draft.explanationScore}
                                onChange={(e) =>
                                  updateScore(answer.id, { explanationScore: e.target.value })
                                }
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-[#8a0b26] focus:bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Feedback untuk Soal Ini
                              </label>
                              <input
                                type="text"
                                value={draft.feedback}
                                onChange={(e) =>
                                  updateScore(answer.id, { feedback: e.target.value })
                                }
                                placeholder="Catatan review (opsional)"
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#8a0b26] focus:bg-white"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="px-5 sm:px-7 py-4 border-t border-slate-200 bg-white flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Tutup
          </button>
          {detail && detail.attempt.status !== "VALIDATED" && (
            <button
              type="button"
              onClick={() => void saveReview(false)}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
            >
              <FloppyDisk size={15} weight="bold" />
              <span>{isSaving ? "Menyimpan..." : "Simpan Draf"}</span>
            </button>
          )}
          {detail && (
            <button
              type="button"
              onClick={() => void saveReview(true)}
              disabled={isSaving || finalPreview === null}
              title={finalPreview === null ? "Lengkapi semua skor terlebih dahulu" : ""}
              className="px-5 py-2.5 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle size={15} weight="bold" />
              <span>
                {isSaving
                  ? "Menyimpan..."
                  : detail.attempt.status === "VALIDATED"
                  ? "Simpan & Validasi Ulang"
                  : "Validasi Nilai"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
