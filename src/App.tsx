import React, { useState, useEffect } from "react";
import {
  Code,
  BookOpen,
  FilePdf,
  UploadSimple,
  CheckCircle,
  Clock,
  WarningCircle,
  User,
  ShieldCheck,
  SignOut,
  SignIn,
  GraduationCap,
  Sparkle,
  ArrowRight,
  ArrowSquareOut,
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

  // Student Submission Form State
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [selectedNim, setSelectedNim] = useState<string>("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successModalData, setSuccessModalData] = useState<any | null>(null);

  // Asprak Modal Controls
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
      setSubmitError("Pilih tugas, identitas mahasiswa, dan unggah berkas laporan PDF.");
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

        // Reset form
        setPdfFile(null);
        fetchData();
      } else {
        setSubmitError(data.message || "Gagal mengumpulkan laporan praktikum.");
      }
    } catch {
      setSubmitError("Terjadi kegagalan jaringan saat mengunggah.");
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
    <div className="min-h-screen flex flex-col bg-[#090d16] text-[#f8fafc] font-sans antialiased selection:bg-[#38bdf8] selection:text-[#090d16]">
      {/* ── Global Header Navigation ── */}
      <header className="sticky top-0 z-40 bg-[#0f172a]/95 backdrop-blur-md border-b border-[#1e293b]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          {/* Logo & Course Info */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-[#0284c7] to-[#0369a1] flex items-center justify-center text-white shadow-lg">
              <Code size={22} weight="bold" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display font-extrabold text-base sm:text-lg tracking-tight text-white">
                  ALPRO 1<span className="text-[#38bdf8]">.GOLANG</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#38bdf8]/10 text-[#38bdf8] border border-[#38bdf8]/30 font-bold hidden sm:inline-block">
                  SEMESTER GANJIL
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium hidden sm:block">
                Portal Praktikum & Auto-Grading Laporan
              </p>
            </div>
          </div>

          {/* Portal Switcher & Auth */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="bg-[#090d16] p-1 rounded-2xl border border-[#1e293b] flex items-center">
              <button
                onClick={() => setActivePortal("mahasiswa")}
                className={`px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  activePortal === "mahasiswa"
                    ? "bg-[#1e293b] text-[#38bdf8] shadow-xs"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Portal Mahasiswa
              </button>

              <button
                onClick={() => {
                  if (!asprakUser) {
                    setIsLoginModalOpen(true);
                  } else {
                    setActivePortal("asprak");
                  }
                }}
                className={`px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  activePortal === "asprak"
                    ? "bg-[#0284c7] text-white shadow-xs"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <span>Dashboard Asprak</span>
                {asprakUser && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </button>
            </div>

            {asprakUser && activePortal === "asprak" && (
              <button
                onClick={handleLogout}
                className="p-2 sm:px-3 sm:py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Keluar Akun"
              >
                <SignOut size={16} />
                <span className="hidden sm:inline">Logout</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Main Workspace View ── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full">
        {/* VIEW 1: PORTAL MAHASISWA */}
        {activePortal === "mahasiswa" && (
          <div className="space-y-8">
            {/* Hero Notification Banner */}
            <div className="bg-gradient-to-r from-[#0c1626] via-[#0f1d33] to-[#0c1626] border border-[#0284c7]/30 p-6 sm:p-8 rounded-3xl relative overflow-hidden shadow-sm">
              <div className="max-w-2xl space-y-2 relative z-10">
                <span className="text-xs font-mono font-bold tracking-wider text-[#38bdf8] uppercase">
                  PENGUMPULAN TUGAS MANDIRI PRAKTIKUM
                </span>
                <h1 className="font-display font-extrabold text-2xl sm:text-4xl text-white tracking-tight">
                  Kumpulkan Laporan Praktikum Alpro 1 Tepat Waktu.
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Pilih modul tugas pekan ini, temukan nama Anda pada daftar, dan unggah laporan dalam format <strong>PDF</strong>. Pastikan kode Golang dan screenshot output terlihat jelas.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Weekly Module Selector & Task Questions */}
              <div className="lg:col-span-7 space-y-6">
                <div>
                  <h3 className="text-xs font-mono font-bold uppercase text-slate-400 tracking-wider mb-3">
                    1. PILIH MODUL PRAKTIKUM PEKAN INI:
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {assignments.map((asg) => {
                      const isSelected = asg.id === selectedAssignmentId;
                      const deadlineDate = new Date(asg.deadline);
                      const isPast = deadlineDate < new Date();
                      return (
                        <button
                          key={asg.id}
                          type="button"
                          onClick={() => setSelectedAssignmentId(asg.id)}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? "bg-[#0f172a] text-white border-[#38bdf8] ring-1 ring-[#38bdf8] shadow-md"
                              : "bg-[#090d16] text-slate-400 border-[#1e293b] hover:border-slate-600"
                          }`}
                        >
                          <div className="flex justify-between items-center text-[10px] font-mono mb-1">
                            <span className={isSelected ? "text-[#38bdf8]" : "text-slate-500"}>
                              PEKAN {asg.week}
                            </span>
                            {isPast && (
                              <span className="text-rose-400 font-bold">DITUTUP</span>
                            )}
                          </div>
                          <h4 className="font-bold text-xs text-white line-clamp-2">
                            {asg.title}
                          </h4>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Assignment Details Card */}
                {activeAssignment && (
                  <div className="bg-[#0f172a] border border-[#334155] rounded-3xl p-6 space-y-4 shadow-sm">
                    <div className="flex flex-wrap justify-between items-start gap-2 border-b border-[#1e293b] pb-4">
                      <div>
                        <span className="text-[10px] font-mono text-[#38bdf8] uppercase tracking-wider block">
                          PETUNJUK & BUTIR SOAL TUGAS
                        </span>
                        <h2 className="font-display font-extrabold text-lg sm:text-xl text-white mt-0.5">
                          {activeAssignment.title}
                        </h2>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[#090d16] border border-[#1e293b] text-right">
                        <span className="text-[10px] text-slate-500 font-mono block">BATAS WAKTU (DUE DATE):</span>
                        <span className="font-mono text-xs font-bold text-amber-400">
                          {new Date(activeAssignment.deadline).toLocaleString("id-ID", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })} WIB
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-slate-300 block">
                        Rincian Soal Praktikum:
                      </span>
                      <div className="p-4 rounded-2xl bg-[#090d16] border border-[#1e293b] text-xs text-slate-300 leading-relaxed font-sans whitespace-pre-line">
                        {activeAssignment.description}
                      </div>
                    </div>

                    {activeAssignment.attachmentUrl && (
                      <div className="pt-2">
                        <a
                          href={activeAssignment.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1e293b] hover:bg-[#243247] text-[#38bdf8] font-semibold text-xs border border-[#334155] transition-colors"
                        >
                          <FilePdf size={18} weight="fill" className="text-rose-400" />
                          <span>Unduh Berkas Lampiran Soal (PDF/Gambar)</span>
                          <ArrowSquareOut size={14} />
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Submission Form */}
              <div className="lg:col-span-5 bg-[#0f172a] border border-[#334155] rounded-3xl p-6 sm:p-7 space-y-6 shadow-xl sticky top-24">
                <div className="border-b border-[#1e293b] pb-3">
                  <span className="text-[10px] font-mono text-[#38bdf8] uppercase tracking-wider block">
                    FORMULIR PENGUMPULAN
                  </span>
                  <h3 className="font-display font-extrabold text-lg text-white">
                    Unggah Laporan PDF
                  </h3>
                </div>

                {submitError && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                    <WarningCircle size={18} weight="fill" className="shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <form onSubmit={handleStudentSubmit} className="space-y-5">
                  {/* Searchable Student Dropdown */}
                  <StudentSelect
                    students={students}
                    selectedNim={selectedNim}
                    onSelect={(std) => setSelectedNim(std.nim)}
                    disabled={isSubmitting}
                  />

                  {/* File Upload Zone */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
                      BERKAS LAPORAN (FORMAT PDF) *
                    </label>

                    <div className="relative border-2 border-dashed border-[#334155] hover:border-[#38bdf8] rounded-2xl p-6 text-center cursor-pointer transition-colors bg-[#090d16]">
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

                      <div className="flex flex-col items-center justify-center gap-2 text-xs">
                        <div className="w-12 h-12 rounded-2xl bg-[#1e293b] text-[#38bdf8] flex items-center justify-center">
                          <FilePdf size={24} weight="duotone" />
                        </div>

                        {pdfFile ? (
                          <div className="space-y-0.5">
                            <p className="font-semibold text-white truncate max-w-xs">{pdfFile.name}</p>
                            <p className="font-mono text-slate-400 text-[11px]">
                              {Math.round(pdfFile.size / 1024)} KB · Siap diunggah
                            </p>
                          </div>
                        ) : (
                          <div>
                            <p className="font-semibold text-white">Klik atau seret file PDF ke sini</p>
                            <p className="text-[11px] text-slate-500 font-mono mt-0.5">Maksimal 25 MB</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Submission Notice */}
                  <div className="p-3.5 rounded-xl bg-[#090d16] border border-[#1e293b] text-[11px] text-slate-400 space-y-1">
                    <div className="font-semibold text-slate-300 flex items-center gap-1.5">
                      <ShieldCheck size={16} className="text-[#38bdf8]" weight="fill" />
                      <span>Ketentuan Pengumpulan:</span>
                    </div>
                    <p>• Pastikan kode program dan tangkapan layar output terminal terbaca jelas.</p>
                    <p>• Jika mengumpulkan setelah tenggat waktu, sistem otomatis mencatat status keterlambatan.</p>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting || !pdfFile || !selectedNim}
                    className="w-full py-3.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Mengunggah & Memverifikasi...</span>
                      </>
                    ) : (
                      <>
                        <span>Kumpulkan Laporan Praktikum</span>
                        <ArrowRight size={18} weight="bold" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: PORTAL ASPRAK & DOSEN */}
        {activePortal === "asprak" && asprakUser && (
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

      {/* ── Footer ── */}
      <footer className="mt-auto border-t border-[#1e293b] bg-[#0c1322] py-6 text-center text-xs text-slate-500 font-mono">
        © 2026 Laboratorium Algoritma & Pemrograman 1 — Teknik Informatika.
      </footer>
    </div>
  );
}
