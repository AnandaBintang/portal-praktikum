import React, { useState, useEffect } from "react";
import {
  FilePdf,
  UploadSimple,
  CheckCircle,
  WarningCircle,
  ShieldCheck,
  SignOut,
  SignIn,
  ArrowSquareOut,
  CaretDown,
  CaretUp,
  FileText,
} from "@phosphor-icons/react";
import { StudentSelect, Student } from "./components/StudentSelect";
import { SubmissionSuccessModal } from "./components/SubmissionSuccessModal";
import { LoginModal } from "./components/LoginModal";
import { AsprakDashboard } from "./components/AsprakDashboard";
import { GradingModal, SubmissionItem } from "./components/GradingModal";
import { ManageStudentsModal } from "./components/ManageStudentsModal";
import { AssignmentModal, AssignmentItem } from "./components/AssignmentModal";

export default function App() {
  const [activePortal, setActivePortal] = useState<"mahasiswa" | "asprak">("mahasiswa");

  // Auth State
  const [asprakUser, setAsprakUser] = useState<{ username: string; name: string; role: string } | null>(() => {
    try {
      const saved = localStorage.getItem("asprak_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  // App Data State
  const [students, setStudents] = useState<Student[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Student Form State
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [selectedNim, setSelectedNim] = useState<string>("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successModalData, setSuccessModalData] = useState<any | null>(null);
  const [isQuestionExpanded, setIsQuestionExpanded] = useState(false);

  // Asprak Modals State
  const [selectedSubmissionForGrade, setSelectedSubmissionForGrade] = useState<SubmissionItem | null>(null);
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AssignmentItem | null>(null);
  const [isManageStudentsOpen, setIsManageStudentsOpen] = useState(false);

  // Fetch Core Data
  const fetchData = async () => {
    try {
      const [resStd, resAsg, resSub] = await Promise.all([
        fetch("/api/students"),
        fetch("/api/assignments"),
        fetch("/api/submissions"),
      ]);

      const [dataStd, dataAsg, dataSub] = await Promise.all([
        resStd.json(),
        resAsg.json(),
        resSub.json(),
      ]);

      if (dataStd.success) setStudents(dataStd.data);
      if (dataAsg.success) {
        setAssignments(dataAsg.data);
        if (!selectedAssignmentId && dataAsg.data.length > 0) {
          setSelectedAssignmentId(dataAsg.data[0].id);
        }
      }
      if (dataSub.success) setSubmissions(dataSub.data);
    } catch (err) {
      console.error("Failed to fetch portal data:", err);
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const activeAssignment = assignments.find((a) => a.id === selectedAssignmentId);
  const selectedStudent = students.find((s) => s.nim === selectedNim);

  // Student Submit Handler
  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignmentId || !selectedNim || !pdfFile) {
      setSubmitError("Lengkapi pilihan modul tugas, identitas mahasiswa, dan unggah berkas laporan PDF.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      const formData = new FormData();
      formData.append("assignmentId", selectedAssignmentId);
      formData.append("studentNim", selectedNim);
      formData.append("pdfFile", pdfFile);

      const res = await fetch("/api/submissions", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSuccessModalData({
          studentName: selectedStudent?.name || "",
          studentNim: selectedStudent?.nim || "",
          assignmentTitle: activeAssignment?.title || "",
          fileName: data.submission.fileName,
          fileSize: data.submission.fileSize,
          submittedAt: data.submission.submittedAt,
          isLate: data.submission.isLate,
          daysLate: data.submission.daysLate,
        });

        // Reset file and selection
        setPdfFile(null);
        setSelectedNim("");
        fetchData();
      } else {
        setSubmitError(data.message || "Gagal mengumpulkan laporan praktikum.");
      }
    } catch {
      setSubmitError("Terjadi gangguan koneksi saat mengunggah berkas.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Asprak Grade Save Handler
  const handleSaveGrade = async (submissionId: string, finalScore: number, feedback: string) => {
    try {
      const res = await fetch(`/api/submissions/${submissionId}/grade`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          finalScore,
          feedback,
          asprakName: asprakUser?.name || "Asprak",
        }),
      });
      if (res.ok) {
        fetchData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (!confirm("Hapus modul tugas ini? Seluruh data terkait akan dihapus.")) return;
    try {
      const res = await fetch(`/api/assignments/${id}`, { method: "DELETE" });
      if (res.ok) {
        fetchData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("asprak_auth_token");
    localStorage.removeItem("asprak_auth_user");
    setAsprakUser(null);
    setActivePortal("mahasiswa");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0f17] text-[#f8fafc] font-sans antialiased selection:bg-[#38bdf8] selection:text-[#0b0f17]">
      {/* ── Minimalist Top Nav ── */}
      <nav className="border-b border-[#1e293b] bg-[#0f172a]/80 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#38bdf8]/10 border border-[#38bdf8]/30 flex items-center justify-center text-[#38bdf8]">
            <FileText size={18} weight="bold" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white tracking-tight">
              Formulir Pengumpulan Praktikum
            </h1>
            <p className="text-[11px] text-slate-400 font-mono">
              Algoritma & Pemrograman 1 · Kelas IF-50-REG-04
            </p>
          </div>
        </div>

        <div>
          {asprakUser ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  setActivePortal(activePortal === "mahasiswa" ? "asprak" : "mahasiswa")
                }
                className="px-3 py-1.5 rounded-lg bg-[#1e293b] hover:bg-[#243247] text-xs font-semibold text-[#38bdf8] border border-[#334155] transition-colors cursor-pointer"
              >
                {activePortal === "mahasiswa" ? "Buka Dashboard Asprak" : "Lihat Tampilan Form"}
              </button>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                title="Keluar"
              >
                <SignOut size={16} />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer py-1 px-2.5 rounded-lg hover:bg-[#1e293b]"
            >
              Login Asprak
            </button>
          )}
        </div>
      </nav>

      {/* ── Main Content Area ── */}
      <main className="flex-1 py-8 px-4 sm:px-6">
        {/* VIEW 1: GOOGLE FORM CLEAN STYLE (STUDENT PORTAL) */}
        {activePortal === "mahasiswa" && (
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Form Header Card */}
            <div className="bg-[#121927] border border-[#202d45] border-t-8 border-t-[#0284c7] rounded-2xl p-6 sm:p-8 shadow-sm space-y-4">
              <div>
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight">
                  Pengumpulan Tugas Praktikum
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
                  Formulir pengumpulan tugas mandiri mingguan praktikum Algoritma & Pemrograman 1 (Golang).
                  Silakan pilih modul tugas, pilih nama Anda pada daftar kelas, dan lampirkan berkas laporan praktikum berformat PDF.
                </p>
              </div>

              <div className="pt-3 border-t border-[#1e293b] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                <span>Kelas: <strong className="text-white">IF-50-REG-04</strong></span>
                <span className="text-rose-400">* Menunjukkan pertanyaan wajib</span>
              </div>
            </div>

            {/* Error Banner */}
            {submitError && (
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <WarningCircle size={18} weight="fill" className="shrink-0 text-rose-400" />
                <span>{submitError}</span>
              </div>
            )}

            <form onSubmit={handleStudentSubmit} className="space-y-4">
              {/* Question 1: Modul Tugas Praktikum */}
              <div className="bg-[#121927] border border-[#202d45] rounded-2xl p-6 space-y-3 shadow-sm">
                <div>
                  <label className="block text-sm font-bold text-white">
                    Modul Tugas Mingguan <span className="text-rose-400">*</span>
                  </label>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Pilih modul praktikum yang ingin Anda kumpulkan
                  </p>
                </div>

                <div className="space-y-2">
                  {assignments.map((asg) => {
                    const isSelected = asg.id === selectedAssignmentId;
                    return (
                      <label
                        key={asg.id}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? "bg-[#16233b] border-[#38bdf8] text-white"
                            : "bg-[#090d16] border-[#1e293b] text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <input
                          type="radio"
                          name="assignmentGroup"
                          checked={isSelected}
                          onChange={() => setSelectedAssignmentId(asg.id)}
                          className="w-4 h-4 mt-0.5 accent-[#0284c7] cursor-pointer shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                            <span className="text-xs font-semibold block leading-snug">{asg.title}</span>
                            <span className="text-[11px] font-mono text-amber-400 shrink-0 whitespace-nowrap">
                              Batas: {new Date(asg.deadline).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono block mt-0.5">Pekan {asg.week}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Collapsible Question / Task Instructions */}
                {activeAssignment && (
                  <div className="pt-2 border-t border-[#1e293b]">
                    <button
                      type="button"
                      onClick={() => setIsQuestionExpanded(!isQuestionExpanded)}
                      className="text-xs text-[#38bdf8] hover:underline flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <span>{isQuestionExpanded ? "Sembunyikan Petunjuk Soal" : "Lihat Petunjuk & Butir Soal"}</span>
                      {isQuestionExpanded ? <CaretUp size={14} /> : <CaretDown size={14} />}
                    </button>

                    {isQuestionExpanded && (
                      <div className="mt-3 p-4 rounded-xl bg-[#090d16] border border-[#1e293b] space-y-2 text-xs text-slate-300">
                        <div className="flex justify-between items-center text-[11px] font-mono pb-2 border-b border-[#1e293b]">
                          <span className="text-slate-400">Tenggat Waktu:</span>
                          <span className="text-amber-400 font-bold">
                            {new Date(activeAssignment.deadline).toLocaleString("id-ID", {
                              weekday: "long",
                              day: "numeric",
                              month: "long",
                              hour: "2-digit",
                              minute: "2-digit",
                            })} WIB
                          </span>
                        </div>
                        <p className="whitespace-pre-line leading-relaxed text-[11px]">
                          {activeAssignment.description}
                        </p>
                        {activeAssignment.attachmentUrl && (
                          <div className="pt-2">
                            <a
                              href={activeAssignment.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-[#38bdf8] hover:underline font-mono text-[11px]"
                            >
                              <FilePdf size={16} weight="fill" className="text-rose-400" />
                              <span>Unduh Berkas Lampiran Soal</span>
                              <ArrowSquareOut size={12} />
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Question 2: Student Identity (Searchable Dropdown) */}
              <div className="bg-[#121927] border border-[#202d45] rounded-2xl p-6 space-y-3 shadow-sm">
                <div>
                  <label className="block text-sm font-bold text-white">
                    Nama & NIM Mahasiswa <span className="text-rose-400">*</span>
                  </label>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Pilih nama Anda dari daftar mahasiswa kelas IF-50-REG-04
                  </p>
                </div>

                <StudentSelect
                  students={students}
                  selectedNim={selectedNim}
                  onSelect={(std) => setSelectedNim(std.nim)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Question 3: PDF File Upload */}
              <div className="bg-[#121927] border border-[#202d45] rounded-2xl p-6 space-y-3 shadow-sm">
                <div>
                  <label className="block text-sm font-bold text-white">
                    Laporan Praktikum (Format PDF) <span className="text-rose-400">*</span>
                  </label>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Unggah 1 file PDF yang memuat source code Golang dan screenshot output eksekusi terminal
                  </p>
                </div>

                <div className="relative border border-dashed border-[#334155] hover:border-[#38bdf8] rounded-xl p-5 text-center cursor-pointer transition-colors bg-[#090d16]">
                  <input
                    type="file"
                    accept=".pdf"
                    required
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        if (!file.name.toLowerCase().endsWith(".pdf")) {
                          setSubmitError("Berkas wajib berformat PDF (.pdf)!");
                          setPdfFile(null);
                        } else {
                          setSubmitError("");
                          setPdfFile(file);
                        }
                      }
                    }}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />

                  {pdfFile ? (
                    <div className="flex items-center justify-between p-3 rounded-lg bg-[#16233b] border border-[#38bdf8]/40 text-left">
                      <div className="flex items-center gap-3 min-w-0">
                        <FilePdf size={28} className="text-rose-400 shrink-0" weight="fill" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{pdfFile.name}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {Math.round(pdfFile.size / 1024)} KB · Berkas PDF siap dikirim
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#38bdf8] font-semibold underline shrink-0">
                        Ganti File
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1.5 text-xs py-2">
                      <UploadSimple size={24} className="text-[#38bdf8]" />
                      <p className="font-semibold text-white">Tambahkan File Laporan</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Pilih file dari perangkat Anda (Maksimal 25 MB)
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Form Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !pdfFile || !selectedNim}
                  className="px-8 py-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? "Mengirim Laporan..." : "Kirim Laporan"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedNim("");
                    setPdfFile(null);
                    setSubmitError("");
                  }}
                  className="text-xs text-slate-400 hover:text-white px-3 py-2 cursor-pointer"
                >
                  Kosongkan formulir
                </button>
              </div>
            </form>
          </div>
        )}

        {/* VIEW 2: ASPRAK & DOSEN DASHBOARD */}
        {activePortal === "asprak" && asprakUser && (
          <div className="max-w-7xl mx-auto">
            <AsprakDashboard
              students={students}
              assignments={assignments}
              submissions={submissions}
              onOpenGradingModal={(sub) => setSelectedSubmissionForGrade(sub)}
              onOpenNewAssignment={() => {
                setEditingAssignment(null);
                setIsAssignmentModalOpen(true);
              }}
              onEditAssignment={(asg) => {
                setEditingAssignment(asg);
                setIsAssignmentModalOpen(true);
              }}
              onDeleteAssignment={handleDeleteAssignment}
              onOpenManageStudents={() => setIsManageStudentsOpen(true)}
              onRefresh={fetchData}
            />
          </div>
        )}
      </main>

      {/* ── Modals ── */}
      <SubmissionSuccessModal
        isOpen={!!successModalData}
        onClose={() => setSuccessModalData(null)}
        data={successModalData}
      />

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onLoginSuccess={(user) => {
          setAsprakUser(user);
          setActivePortal("asprak");
        }}
      />

      <GradingModal
        isOpen={!!selectedSubmissionForGrade}
        onClose={() => setSelectedSubmissionForGrade(null)}
        submission={selectedSubmissionForGrade}
        onSaveGrade={handleSaveGrade}
      />

      <ManageStudentsModal
        isOpen={isManageStudentsOpen}
        onClose={() => setIsManageStudentsOpen(false)}
        students={students}
        onRefresh={fetchData}
      />

      <AssignmentModal
        isOpen={isAssignmentModalOpen}
        onClose={() => setIsAssignmentModalOpen(false)}
        assignment={editingAssignment}
        onRefresh={fetchData}
      />

      {/* ── Minimal Footer ── */}
      <footer className="mt-auto border-t border-[#1e293b]/60 py-6 text-center text-xs text-slate-500 font-mono">
        Praktikum Algoritma & Pemrograman 1 — Teknik Informatika
      </footer>
    </div>
  );
}
