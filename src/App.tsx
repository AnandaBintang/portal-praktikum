import React, { lazy, Suspense, useState, useEffect, useMemo, useRef } from "react";
import {
  FilePdf,
  UploadSimple,
  WarningCircle,
  SignOut,
  FileText,
  CaretDown,
  Eye,
  ArrowSquareOut,
  ArrowLeft,
  ArrowsClockwise,
  DownloadSimple,
  CheckCircle,
  Trophy,
} from "@phosphor-icons/react";
import { Student } from "./types/student";
import { StudentIdentityField, VerifiedStudent } from "./components/StudentIdentityField";
import { GroupMemberInput } from "./components/GroupMemberInput";
import { AssignmentSelect } from "./components/AssignmentSelect";
import { SubmissionSuccessModal } from "./components/SubmissionSuccessModal";
import { ResubmitConfirmModal } from "./components/ResubmitConfirmModal";
import { LoginModal } from "./components/LoginModal";
import { AsprakDashboard } from "./components/AsprakDashboard";
import { GradingModal, SubmissionItem, RubricScores } from "./components/GradingModal";
import { ManageStudentsModal } from "./components/ManageStudentsModal";
import { AssignmentModal, AssignmentItem } from "./components/AssignmentModal";
import { QuizBonusRecord } from "./components/QuizBonusModal";
import { StudentCheckPage } from "./components/StudentCheckPage";
import { ProdiType, PRODI_CONFIGS, activeSemester } from "./types/prodi";
import { SettingsModal } from "./components/SettingsModal";
import { OnsiteDashboard } from "./components/OnsiteDashboard";
import { useLocation, useSearch } from "wouter";
import { confirmDialog, notify } from "./components/dialogs";
import { StaffAccountsModal } from "./components/StaffAccountsModal";
import { NotificationSettingsModal } from "./components/NotificationSettingsModal";
import { AuditLogModal } from "./components/AuditLogModal";
import { ErrorBoundary } from "./components/ErrorBoundary";

const OnsiteStudentPage = lazy(() => import("./components/OnsiteStudentPage"));

/** Pengumpulan milik mahasiswa terverifikasi untuk tugas terpilih (dari /api/student/lookup). */
interface OwnSubmission {
  submittedAt: string;
  fileName: string;
  quizRank: number | null;
  quizBonus: number | null;
  /** Sudah divalidasi pengelola dan belum dibuka kuncinya: tidak bisa dikumpulkan ulang. */
  locked: boolean;
}

function resolveDashboardProdi(user: { prodi?: string[]; assignedClasses?: string[] }, current: ProdiType | null): ProdiType {
  const allowed = user.prodi || [];
  if (allowed.length === 1) return allowed[0] as ProdiType;
  if (current && (allowed.includes(current) || user.assignedClasses?.includes("*"))) return current;
  return allowed.includes("bisnis-digital") ? "bisnis-digital" : "informatika";
}

function prodiFromPath(path: string): ProdiType | null {
  if (path.startsWith("/bisnis-digital")) return "bisnis-digital";
  if (path.startsWith("/informatika")) return "informatika";
  return null;
}

export default function App() {
  // URL adalah sumber keadaan navigasi: /<prodi>?view=dashboard&tab=onsite, /cek, /onsite.
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const path = location.toLowerCase();
  const currentProdi = prodiFromPath(path);
  const prodiConfig = currentProdi ? PRODI_CONFIGS[currentProdi] : null;

  // Auth State
  const [asprakUser, setAsprakUser] = useState<{
    username: string;
    name: string;
    role: string;
    assignedClasses?: string[];
    prodi?: string[];
  } | null>(null);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const deepLinkNimApplied = useRef(false);
  const routeParams = new URLSearchParams(search);
  const activePortal = routeParams.get("view") === "dashboard" && asprakUser ? "asprak" : "mahasiswa";
  const dashboardView = routeParams.get("tab") === "onsite" ? "onsite" : "tugas";

  // App Data State
  const [students, setStudents] = useState<Student[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const [quizBonus, setQuizBonus] = useState<QuizBonusRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Student Form State
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [selectedClass, setSelectedClass] = useState<string>(() => {
    if (currentProdi) {
      const cfg = PRODI_CONFIGS[currentProdi];
      return cfg.classes.length === 1 ? cfg.classes[0] : "";
    }
    return "";
  });
  // Identitas mahasiswa: NIM + PIN diverifikasi server; daftar mahasiswa tidak dimuat di halaman publik.
  const [selectedNim, setSelectedNim] = useState<string>("");
  const [studentPin, setStudentPin] = useState("");
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudent | null>(null);
  const [ownSubmission, setOwnSubmission] = useState<OwnSubmission | null>(null);
  const [identityError, setIdentityError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectedGroupNims, setSelectedGroupNims] = useState<string[]>([]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successModalData, setSuccessModalData] = useState<any | null>(null);
  const [isTaskPreviewOpen, setIsTaskPreviewOpen] = useState(false);
  // Lampiran soal hanya dimuat setelah identitas terverifikasi (NIM + PIN lewat body, bukan URL).
  const [attachment, setAttachment] = useState<{ url: string; type: string } | null>(null);
  const [attachmentError, setAttachmentError] = useState("");
  const [isResubmitConfirmOpen, setIsResubmitConfirmOpen] = useState(false);

  // Asprak Modals State
  const [selectedSubmissionForGrade, setSelectedSubmissionForGrade] = useState<SubmissionItem | null>(null);
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AssignmentItem | null>(null);
  const [isManageStudentsOpen, setIsManageStudentsOpen] = useState(false);
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [manageStudentsInitialClass, setManageStudentsInitialClass] = useState("");

  // Fetch Core Data
  const fetchData = async () => {
    // Daftar mahasiswa, pengumpulan, dan bonus quiz hanya tersedia untuk pengelola (sesuai kelasnya).
    const getData = async <T,>(url: string): Promise<T | null> => {
      const body = await (await fetch(url)).json();
      return body.success ? (body.data as T) : null;
    };
    try {
      const [asg, quiz] = await Promise.all([
        getData<AssignmentItem[]>("/api/assignments"),
        asprakUser ? getData<QuizBonusRecord[]>("/api/quiz-bonus") : null,
      ]);
      if (asg) setAssignments(asg);
      // Gagal ambil (5xx, 403 sesaat): pertahankan data lama. Kosongkan hanya bila bukan pengelola.
      if (!asprakUser) setQuizBonus([]);
      else if (quiz) setQuizBonus(quiz);
      setDataVersion((v) => v + 1);
    } catch (err) {
      console.error("Failed to fetch portal data:", err);
    } finally {
      setIsLoadingData(false);
    }
  };

  // Daftar mahasiswa hanya dimuat selagi dialog pengelolaannya terbuka.
  useEffect(() => {
    if (!asprakUser || !isManageStudentsOpen) return;
    void fetch("/api/students")
      .then((res) => res.json())
      .then((body) => {
        if (body.success) setStudents(body.data);
        else notify(body.message || "Gagal memuat daftar mahasiswa.");
      })
      .catch(() => notify("Terjadi kesalahan koneksi."));
  }, [asprakUser, isManageStudentsOpen, dataVersion]);

  // Pulihkan sesi dari cookie server (satu-satunya sumber identitas pengelola).
  useEffect(() => {
    localStorage.removeItem("asprak_auth_token");
    localStorage.removeItem("asprak_auth_user");
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.user || data.user.mustChangePassword) return;
        setAsprakUser(data.user);
      })
      .catch(() => {});
  }, []);

  // Sesi berakhir di tengah pemakaian: server menjawab 401 di route pengelola.
  // Kembalikan pengguna ke layar login alih-alih membiarkan dashboard yang sudah tak berfungsi.
  const asprakUserRef = useRef(asprakUser);
  useEffect(() => {
    asprakUserRef.current = asprakUser;
  }, [asprakUser]);
  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const res = await originalFetch(...args);
      // Hanya 401 bertanda SESSION_REQUIRED yang berarti sesi pengelola habis; 401 karena
      // NIM/PIN mahasiswa salah tidak boleh memunculkan layar login.
      if (res.status === 401 && asprakUserRef.current) {
        const body = await res.clone().json().catch(() => null);
        if (body?.code === "SESSION_REQUIRED") {
          setAsprakUser(null);
          setIsLoginModalOpen(true);
        }
      }
      return res;
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  useEffect(() => {
    fetchData();
  }, [asprakUser]);

  /** Verifikasi berlaku untuk pasangan NIM+PIN yang diketik; mengubah salah satunya membatalkannya. */
  const resetVerification = () => {
    setVerifiedStudent(null);
    setOwnSubmission(null);
    setIdentityError("");
    setSelectedGroupNims([]);
  };
  const clearIdentity = () => {
    setSelectedNim("");
    setStudentPin("");
    resetVerification();
  };

  type LookupResult =
    | { data: { student: VerifiedStudent; submission: OwnSubmission | null } }
    | { error: string };
  const lookupStudent = async (assignmentId?: string): Promise<LookupResult> => {
    const res = await fetch("/api/student/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nim: selectedNim.trim(), pin: studentPin, assignmentId }),
    });
    const body = await res.json();
    return res.ok && body.success
      ? { data: body.data }
      : { error: (body.message as string) || "Verifikasi gagal." };
  };

  const handleVerifyIdentity = async () => {
    setIsVerifying(true);
    setIdentityError("");
    try {
      const result = await lookupStudent(selectedAssignmentId || undefined);
      if ("error" in result) {
        resetVerification();
        setIdentityError(result.error);
        return;
      }
      const { student, submission } = result.data;
      if (prodiConfig && !prodiConfig.classes.includes(student.class)) {
        resetVerification();
        setIdentityError(`NIM ini terdaftar di kelas ${student.class}, bukan ${prodiConfig.shortName}.`);
        return;
      }
      if (selectedClass && selectedClass !== student.class) {
        resetVerification();
        setIdentityError(`NIM ini terdaftar di kelas ${student.class}, bukan kelas ${selectedClass}.`);
        return;
      }
      setSelectedClass(student.class);
      setVerifiedStudent(student);
      setOwnSubmission(submission);
    } catch {
      setIdentityError("Terjadi gangguan koneksi. Coba lagi.");
    } finally {
      setIsVerifying(false);
    }
  };

  // Ganti tugas saat sudah terverifikasi: ambil ulang pengumpulan sendiri untuk tugas itu.
  useEffect(() => {
    if (!verifiedStudent || !selectedAssignmentId) {
      setOwnSubmission(null);
      return;
    }
    let cancelled = false;
    void lookupStudent(selectedAssignmentId)
      .then((result) => {
        if (!cancelled && "data" in result) setOwnSubmission(result.data.submission);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verifiedStudent, selectedAssignmentId]);

  // Pindah prodi (tautan, tombol, atau back/forward): form mahasiswa dimulai bersih.
  const previousProdi = useRef(currentProdi);
  useEffect(() => {
    if (previousProdi.current === currentProdi) return;
    previousProdi.current = currentProdi;
    const classes = currentProdi ? PRODI_CONFIGS[currentProdi].classes : [];
    setSelectedClass(classes.length === 1 ? classes[0] : "");
    clearIdentity();
  }, [currentProdi]);

  const navigate = (prodi: ProdiType | null, view: "mahasiswa" | "asprak" = "mahasiswa", replace = false) => {
    setLocation(prodi ? `/${prodi}${view === "asprak" ? "?view=dashboard" : ""}` : "/", { replace });
  };

  const handleNavigateHome = () => {
    navigate(null);
  };

  const activeAssignment = assignments.find((a) => a.id === selectedAssignmentId);
  const selectedStudent = verifiedStudent;

  // Filter assignments available for this student based on prodi and selected class
  const availableAssignments = useMemo(() => {
    if (!prodiConfig) return assignments;
    const activeClass =
      selectedClass || (prodiConfig.classes.length === 1 ? prodiConfig.classes[0] : "");
    if (!activeClass && prodiConfig.classes.length > 1) {
      return [];
    }
    return assignments.filter((asg) => {
      if (asg.prodi && asg.prodi !== currentProdi) return false;
      if (asg.targetClasses && Array.isArray(asg.targetClasses)) {
        if (asg.targetClasses.includes("*")) return true;
        if (activeClass && asg.targetClasses.includes(activeClass)) return true;
        return false;
      }
      return true;
    });
  }, [assignments, prodiConfig, currentProdi, selectedClass]);

  // Deep link dari halaman cek tugas: ?tugas=<id>&nim=<nim>
  useEffect(() => {
    if (!currentProdi || isLoadingData) return;
    const params = new URLSearchParams(window.location.search);
    const nim = params.get("nim");
    const tugas = params.get("tugas");
    if (!nim && !tugas) return;

    // NIM dari tautan hanya mengisi kolom; PIN tetap harus diketik mahasiswa.
    if (nim && !deepLinkNimApplied.current) {
      deepLinkNimApplied.current = true;
      setSelectedNim(nim);
    }

    if (tugas && tugas !== selectedAssignmentId && availableAssignments.some((a) => a.id === tugas)) {
      setSelectedAssignmentId(tugas);
      setIsTaskPreviewOpen(false);
      window.setTimeout(() => {
        document.getElementById("form-pengumpulan")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    }
  }, [currentProdi, isLoadingData, availableAssignments, selectedAssignmentId]);

  // Reset selected assignment if it is no longer in available assignments
  useEffect(() => {
    if (selectedAssignmentId && !availableAssignments.some((a) => a.id === selectedAssignmentId)) {
      setSelectedAssignmentId("");
      setIsTaskPreviewOpen(false);
    }
  }, [availableAssignments, selectedAssignmentId]);

  const currentActiveAssignment = availableAssignments.find((a) => a.id === selectedAssignmentId);

  const attachmentRoute = currentActiveAssignment?.attachmentUrl || "";
  useEffect(() => {
    setAttachment(null);
    setAttachmentError("");
    if (!attachmentRoute || !verifiedStudent) return;
    let objectUrl = "";
    let cancelled = false;
    fetch(attachmentRoute, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nim: verifiedStudent.nim, pin: studentPin }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "Lampiran soal tidak dapat dimuat.");
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setAttachment({ url: objectUrl, type: blob.type });
      })
      .catch((err: Error) => {
        if (!cancelled) setAttachmentError(err.message);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // PIN sengaja tidak jadi dependensi: lampiran dimuat ulang saat identitas atau tugas berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachmentRoute, verifiedStudent]);

  // Pengumpulan sendiri (dari lookup server) untuk tugas terpilih
  const existingSubmission = ownSubmission;
  const studentQuizRank = ownSubmission?.quizRank ? Number(ownSubmission.quizRank) : 0;
  const studentQuizBonus = ownSubmission?.quizRank ? Number(ownSubmission.quizBonus) || 0 : 0;

  // Actual submission execution
  const executeSubmission = async () => {
    setIsSubmitting(true);
    setSubmitError("");

    try {
      const formData = new FormData();
      formData.append("assignmentId", selectedAssignmentId);
      formData.append("studentNim", selectedNim.trim());
      formData.append("studentPin", studentPin);
      formData.append("pdfFile", pdfFile!);
      formData.append("prodi", currentProdi || "informatika");
      formData.append(
        "studentClass",
        selectedClass || selectedStudent?.class || prodiConfig?.defaultClass || ""
      );
      if (currentActiveAssignment?.isGroupTask && selectedGroupNims.length > 0) {
        formData.append("groupMemberNims", JSON.stringify(selectedGroupNims));
      }

      const res = await fetch("/api/submissions", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setIsResubmitConfirmOpen(false);
        setSuccessModalData({
          studentName: selectedStudent?.name || "",
          studentNim: selectedStudent?.nim || "",
          assignmentTitle: activeAssignment?.title || "",
          fileName: data.submission.fileName,
          fileSize: data.submission.fileSize,
          submittedAt: data.submission.submittedAt,
          isLate: data.submission.isLate,
          daysLate: data.submission.daysLate,
          isResubmission: Boolean(data.isResubmission),
          memberCount: data.memberCount,
        });

        // Reset file dan identitas (komputer lab dipakai bergantian)
        setPdfFile(null);
        clearIdentity();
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

  // Student Submit Handler
  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prodiConfig && prodiConfig.classes.length > 1 && !selectedClass) {
      setSubmitError("Silakan pilih kelas praktikum Anda terlebih dahulu.");
      return;
    }
    if (!verifiedStudent) {
      setSubmitError("Verifikasi identitas Anda terlebih dahulu.");
      return;
    }
    if (!selectedAssignmentId || !pdfFile) {
      setSubmitError("Lengkapi pilihan tugas pekanan dan unggah berkas PDF atau ZIP.");
      return;
    }
    if (currentActiveAssignment?.isGroupTask && selectedGroupNims.length < 1) {
      setSubmitError("Tugas kelompok wajib memilih minimal 1 anggota selain perwakilan.");
      return;
    }

    if (existingSubmission?.locked) {
      setSubmitError("Laporan Anda sudah divalidasi pengelola dan terkunci. Hubungi asisten praktikum untuk membuka kunci.");
      return;
    }

    // If already submitted, open confirmation modal
    if (existingSubmission) {
      setIsResubmitConfirmOpen(true);
      return;
    }

    await executeSubmission();
  };

  // Asprak Grade Save Handler
  const handleSaveGrade = async (
    submissionId: string,
    finalScore: number,
    feedback: string,
    isAiIndicated?: boolean,
    aiIndicatedReason?: string,
    rubricScores?: RubricScores
  ) => {
    try {
      const res = await fetch(`/api/submissions/${submissionId}/grade`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          finalScore,
          feedback,
          isAiIndicated,
          aiIndicatedReason,
          rubricScores,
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
    const title = assignments.find((a) => a.id === id)?.title ?? id;
    const ok = await confirmDialog({
      title: `Hapus tugas "${title}"?`,
      message: "Tugas yang sudah memiliki pengumpulan atau bonus quiz tidak dapat dihapus.",
      confirmLabel: "Hapus tugas",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/assignments/${id}`, { method: "DELETE" });
      if (res.ok) {
        fetchData();
      } else {
        notify((await res.json().catch(() => null))?.message || "Gagal menghapus tugas.");
      }
    } catch (e) {
      console.error(e);
      notify("Terjadi kesalahan koneksi.");
    }
  };

  const handleLogout = () => {
    void fetch("/api/auth/logout", { method: "POST" });
    setAsprakUser(null);
    navigate(currentProdi, "mahasiswa");
  };

  const handleLoginSuccess = (user: {
    username: string;
    name: string;
    role: string;
    assignedClasses?: string[];
    prodi?: string[];
  }) => {
    setAsprakUser(user);
    // Automatically route to the appropriate dashboard based on user's role and prodi
    const userProdis = user.prodi || [];
    let targetProdi: ProdiType = "informatika";

    if (userProdis.length === 1) {
      targetProdi = userProdis[0] as ProdiType;
    } else if (
      currentProdi &&
      (userProdis.includes(currentProdi) || user.assignedClasses?.includes("*"))
    ) {
      targetProdi = currentProdi;
    } else if (userProdis.length > 0) {
      targetProdi = userProdis[0] as ProdiType;
    }

    navigate(targetProdi, "asprak");
  };

  // Dashboard selalu berada pada prodi yang boleh diakses; tab pada URL dipertahankan.
  useEffect(() => {
    if (activePortal !== "asprak" || !asprakUser) return;
    const target = resolveDashboardProdi(asprakUser, currentProdi);
    if (target !== currentProdi) setLocation(`/${target}?${search}`, { replace: true });
  }, [activePortal, asprakUser, currentProdi, search]);

  if (path.startsWith("/onsite")) {
    return (
      <ErrorBoundary key="onsite">
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-xs font-mono text-slate-500">
              Memuat halaman asesmen...
            </div>
          }
        >
          <OnsiteStudentPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (path.startsWith("/cek")) {
    return (
      <ErrorBoundary key="cek">
        <StudentCheckPage />
      </ErrorBoundary>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f1f5f9] text-slate-900 font-sans antialiased selection:bg-[#8a0b26] selection:text-white">
      {/* ── Minimalist Top Nav ── */}
      <nav className="border-b border-slate-200 bg-white/95 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
        <div
          onClick={handleNavigateHome}
          className="flex items-center gap-2.5 cursor-pointer select-none group min-w-0"
          title="Kembali ke Menu Utama"
        >
          <div className="w-8 h-8 rounded-lg bg-[#fdf2f4] border border-[#fecdd3] group-hover:border-[#8a0b26] flex items-center justify-center text-[#8a0b26] shrink-0 transition-colors">
            <FileText size={18} weight="bold" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 tracking-tight group-hover:text-[#8a0b26] transition-colors leading-tight">
              {prodiConfig ? `Praktikum ${prodiConfig.courseName}` : "Portal Praktikum"}
            </h1>
            <p className="hidden sm:block text-[11px] text-slate-500 font-mono">
              {prodiConfig ? `${prodiConfig.name} (${prodiConfig.courseName})` : "Pilih Program Studi"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Back to Main Menu Button (only shown when inside a prodi portal) */}
          {currentProdi && (
            <button
              type="button"
              onClick={handleNavigateHome}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" />
              <span><span className="hidden sm:inline">Kembali ke </span>Menu Utama</span>
            </button>
          )}

          {asprakUser ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (activePortal === "mahasiswa") {
                    navigate(resolveDashboardProdi(asprakUser, currentProdi), "asprak");
                  } else {
                    navigate(currentProdi, "mahasiswa");
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#8a0b26] border border-slate-200 transition-colors cursor-pointer"
              >
                {activePortal === "mahasiswa" ? "Dashboard" : "Form"}
              </button>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                title="Keluar"
              >
                <SignOut size={16} />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="text-xs text-slate-600 hover:text-[#8a0b26] font-medium transition-colors cursor-pointer py-1.5 px-3 rounded-lg hover:bg-slate-100"
            >
              Login Asprak
            </button>
          )}
        </div>
      </nav>

      {/* ── Main Content Area ── */}
      <main className="flex-1 py-8 px-4 sm:px-6">
        {/* VIEW 0: PRODI SELECTION LANDING (WHEN AT BASE URL /) */}
        {activePortal === "mahasiswa" && !prodiConfig && (
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Header Card */}
            <div className="bg-white border border-slate-200 border-t-[10px] border-t-[#8a0b26] rounded-2xl p-6 sm:p-8 shadow-xs space-y-3">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#fdf2f4] text-[#8a0b26] border border-[#fecdd3] text-[10px] font-mono font-bold">
                PORTAL RESMI PRAKTIKUM
              </span>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                Portal Pengumpulan Tugas Praktikum
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Selamat datang di portal resmi pengumpulan dan evaluasi praktikum mandiri untuk mata kuliah <strong>Algoritma Pemrograman 1</strong> (S1 Informatika) dan <strong>Basis Data</strong> (S1 Bisnis Digital).
                Silakan pilih program studi Anda untuk menuju formulir pengumpulan dan spesifikasi tugas pekanan.
              </p>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>Semester {activeSemester}</span>
                <span className="text-[#8a0b26] font-medium">Pilih Program Studi</span>
              </div>
            </div>

            {/* Program Studi Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: S1 Informatika */}
              <button
                type="button"
                onClick={() => navigate("informatika")}
                className="w-full bg-white border border-slate-200 hover:border-[#8a0b26] hover:ring-2 hover:ring-[#8a0b26]/10 rounded-2xl p-6 text-left transition-all group cursor-pointer shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 group-hover:bg-[#fdf2f4] text-slate-700 group-hover:text-[#8a0b26] border border-slate-200 group-hover:border-[#fecdd3] text-[11px] font-mono font-bold transition-colors">
                      {PRODI_CONFIGS.informatika.classes.join(", ")}
                    </span>
                    <div className="w-8 h-8 rounded-xl bg-slate-50 group-hover:bg-[#fdf2f4] text-slate-500 group-hover:text-[#8a0b26] flex items-center justify-center transition-colors">
                      <ArrowSquareOut size={18} weight="bold" />
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#8a0b26] font-bold uppercase tracking-wider block mb-1">
                      Mata Kuliah: Algoritma Pemrograman 1
                    </span>
                    <h3 className="font-display font-bold text-lg text-slate-900 group-hover:text-[#8a0b26] transition-colors">
                      {PRODI_CONFIGS.informatika.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      Pengumpulan tugas praktikum Algoritma Pemrograman 1, unduh template resmi Word (.docx), dan monitoring kelas {PRODI_CONFIGS.informatika.classes.join(", ")}.
                    </p>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#8a0b26]">
                  <span>Buka Portal Pengumpulan</span>
                  <span className="transform group-hover:translate-x-1 transition-transform font-bold">&rarr;</span>
                </div>
              </button>

              {/* Option 2: S1 Bisnis Digital */}
              <button
                type="button"
                onClick={() => navigate("bisnis-digital")}
                className="w-full bg-white border border-slate-200 hover:border-[#8a0b26] hover:ring-2 hover:ring-[#8a0b26]/10 rounded-2xl p-6 text-left transition-all group cursor-pointer shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {PRODI_CONFIGS["bisnis-digital"].classes.map((cls) => (
                        <span
                          key={cls}
                          className="px-2 py-0.5 rounded-lg bg-slate-100 group-hover:bg-[#fdf2f4] text-slate-700 group-hover:text-[#8a0b26] border border-slate-200 group-hover:border-[#fecdd3] text-[10px] font-mono font-bold transition-colors"
                        >
                          {cls}
                        </span>
                      ))}
                    </div>
                    <div className="w-8 h-8 rounded-xl bg-slate-50 group-hover:bg-[#fdf2f4] text-slate-500 group-hover:text-[#8a0b26] flex items-center justify-center transition-colors shrink-0">
                      <ArrowSquareOut size={18} weight="bold" />
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#8a0b26] font-bold uppercase tracking-wider block mb-1">
                      Mata Kuliah: Basis Data
                    </span>
                    <h3 className="font-display font-bold text-lg text-slate-900 group-hover:text-[#8a0b26] transition-colors">
                      {PRODI_CONFIGS["bisnis-digital"].name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      Pengumpulan laporan praktikum Sistem Basis Data, unduh template resmi Word (.docx), dan monitoring kelas {PRODI_CONFIGS["bisnis-digital"].classes.join(", ")}.
                    </p>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#8a0b26]">
                  <span>Buka Portal Pengumpulan</span>
                  <span className="transform group-hover:translate-x-1 transition-transform font-bold">&rarr;</span>
                </div>
              </button>
            </div>

            {/* Cek tugas dan nilai */}
            <a
              href="/cek"
              className="flex items-center justify-between gap-3 bg-white border border-slate-200 hover:border-[#8a0b26] rounded-2xl p-5 transition-colors group shadow-xs"
            >
              <div>
                <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">Riwayat Praktikum</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 group-hover:text-[#8a0b26] transition-colors">
                  Cek tugas yang belum dikumpul dan nilai
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Masukkan NIM, lihat status tiap pekan beserta nilai yang sudah divalidasi asisten.
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-slate-50 group-hover:bg-[#fdf2f4] text-slate-500 group-hover:text-[#8a0b26] flex items-center justify-center transition-colors shrink-0">
                <ArrowSquareOut size={18} weight="bold" />
              </div>
            </a>

            {/* Asesmen Onsite */}
            <a
              href="/onsite"
              className="flex items-center justify-between gap-3 bg-white border border-slate-200 hover:border-[#8a0b26] rounded-2xl p-5 transition-colors group shadow-xs"
            >
              <div>
                <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#8a0b26]">Asesmen Onsite</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 group-hover:text-[#8a0b26] transition-colors">
                  Masuk asesmen livecode ber-timer
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Masukkan kode asesmen dari asisten praktikum untuk mengerjakan soal livecode dan penjelasan.
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-slate-50 group-hover:bg-[#fdf2f4] text-slate-500 group-hover:text-[#8a0b26] flex items-center justify-center transition-colors shrink-0">
                <ArrowSquareOut size={18} weight="bold" />
              </div>
            </a>

            {/* Information Note Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">Petunjuk Pengumpulan Praktikum:</p>
              <p>
                Pastikan Anda memilih program studi yang sesuai dengan kelas terdaftar Anda. Berkas pengumpulan harus mengikuti format yang diminta pada instruksi tugas; formulir menerima PDF atau ZIP (.zip).
              </p>
            </div>
          </div>
        )}

        {/* VIEW 1: GOOGLE FORMS CLEAN LIGHT STYLE (STUDENT PORTAL WHEN PRODI SELECTED) */}
        {activePortal === "mahasiswa" && prodiConfig && (
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Form Header Card with iconic crimson accent top bar */}
            <div className="bg-white border border-slate-200 border-t-[10px] border-t-[#8a0b26] rounded-2xl p-6 sm:p-8 shadow-xs space-y-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#fdf2f4] text-[#8a0b26] border border-[#fecdd3] text-[10px] font-mono font-bold">
                    PROGRAM STUDI {prodiConfig.name.toUpperCase()}
                  </span>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono font-bold">
                    MATA KULIAH: {prodiConfig.courseName.toUpperCase()}
                  </span>
                </div>
                <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  Pengumpulan Praktikum {prodiConfig.courseName}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                  {prodiConfig.description} Silakan pilih tugas pekanan, lengkapi identitas Anda, dan lampirkan berkas sesuai format instruksi (PDF atau ZIP).
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono">
                <span>Kelas: <strong className="text-slate-900 font-bold">{prodiConfig.classes.join(", ")}</strong></span>
                <span className="text-[#8a0b26] font-medium">* Menunjukkan pertanyaan wajib</span>
              </div>
            </div>

            {/* Error Banner */}
            {submitError && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <WarningCircle size={18} weight="fill" className="shrink-0 text-rose-600" />
                <span>{submitError}</span>
              </div>
            )}

            <form id="form-pengumpulan" onSubmit={handleStudentSubmit} className="space-y-4 scroll-mt-24">
              {/* Question 1: Pilihan Kelas Praktikum (If multi-class prodi) */}
              {prodiConfig.classes.length > 1 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                  <div>
                    <label className="block text-sm font-bold text-slate-900">
                      Pilihan Kelas Praktikum <span className="text-[#8a0b26]">*</span>
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pilih kelas praktikum Anda terlebih dahulu ({prodiConfig.classes.join(", ")})
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    {prodiConfig.classes.map((cls) => {
                      const isSelected = selectedClass === cls;
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => {
                            setSelectedClass(cls);
                            if (verifiedStudent && verifiedStudent.class !== cls) resetVerification();
                          }}
                          className={`min-h-[48px] py-2.5 px-2 rounded-xl border text-center font-mono font-bold text-xs transition-all cursor-pointer ${
                            isSelected
                              ? "bg-[#fdf2f4] border-[#8a0b26] text-[#8a0b26] shadow-xs ring-2 ring-[#8a0b26]/20"
                              : "bg-slate-50 hover:bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                          }`}
                        >
                          <div className="text-sm">{cls}</div>
                          <div className="text-[10px] text-slate-500 font-sans font-normal mt-0.5">
                            Kelas {cls}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Question 2: Tugas Pekanan (Week) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs">
                <div>
                  <label className="block text-sm font-bold text-slate-900">
                    Pilihan Tugas Pekanan (Week) <span className="text-[#8a0b26]">*</span>
                  </label>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {prodiConfig.classes.length > 1 && !selectedClass
                      ? "Pilih kelas praktikum Anda di atas terlebih dahulu untuk melihat daftar tugas"
                      : "Pilih pekan tugas untuk melihat butir soal dan mengumpulkan laporan"}
                  </p>
                </div>

                {/* Custom Assignment Dropdown Selector */}
                <AssignmentSelect
                  assignments={availableAssignments}
                  selectedAssignmentId={selectedAssignmentId}
                  onSelect={(asg) => {
                    setSelectedAssignmentId(asg.id);
                    setIsTaskPreviewOpen(false);
                  }}
                  disabled={isSubmitting || (prodiConfig.classes.length > 1 && !selectedClass)}
                />

                {/* Info Detail Soal & Lampiran */}
                {currentActiveAssignment && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 border-b border-slate-200">
                      <span className="text-xs font-bold text-slate-900 uppercase font-mono tracking-wider">
                        Rincian & Butir Soal Praktikum
                      </span>
                      <span className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded shrink-0 self-start sm:self-auto font-medium">
                        Batas: {new Date(currentActiveAssignment.deadline).toLocaleDateString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          weekday: "long",
                          day: "numeric",
                          month: "short",
                        })} ({new Date(currentActiveAssignment.deadline).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })} WIB)
                      </span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 leading-relaxed font-sans whitespace-pre-line shadow-2xs">
                      {currentActiveAssignment.description}
                    </div>

                    {currentActiveAssignment.attachmentUrl && !verifiedStudent && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Verifikasi NIM dan PIN di bawah untuk melihat lembar soal asli.
                      </p>
                    )}
                    {currentActiveAssignment.attachmentUrl && verifiedStudent && attachmentError && (
                      <p role="alert" className="text-[11px] text-rose-600 pt-1">{attachmentError}</p>
                    )}
                    {currentActiveAssignment.attachmentUrl && verifiedStudent && attachment && (
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setIsTaskPreviewOpen(!isTaskPreviewOpen)}
                            className="font-semibold text-[#8a0b26] hover:underline flex items-center gap-1.5 cursor-pointer py-1"
                          >
                            <Eye size={16} weight="bold" />
                            <span>{isTaskPreviewOpen ? "Sembunyikan Lembar Soal" : "Lihat Lembar Soal Asli"}</span>
                          </button>

                          <a
                            href={attachment.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-mono text-slate-500 hover:text-slate-900 flex items-center gap-1 underline"
                          >
                            <span>Buka berkas di tab baru</span>
                            <ArrowSquareOut size={12} />
                          </a>
                        </div>

                        {isTaskPreviewOpen && attachment.type.startsWith("image/") && (
                          <div className="p-2 rounded-xl bg-white border border-slate-200 shadow-xs animate-in fade-in duration-150">
                            <img
                              src={attachment.url}
                              alt="Lembar Soal Praktikum"
                              className="w-full max-h-96 object-contain rounded-lg border border-slate-100 mx-auto"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Question 2: Student Identity (NIM + PIN) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                <div>
                  <label className="block text-sm font-bold text-slate-900">
                    NIM & PIN Mahasiswa ({prodiConfig.shortName}) <span className="text-[#8a0b26]">*</span>
                  </label>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Masukkan NIM dan PIN dari asisten praktikum, lalu tekan Verifikasi. Belum punya PIN? Kosongkan kolom PIN.
                  </p>
                </div>

                <StudentIdentityField
                  nim={selectedNim}
                  pin={studentPin}
                  onNimChange={(v) => {
                    setSelectedNim(v);
                    resetVerification();
                  }}
                  onPinChange={(v) => {
                    setStudentPin(v);
                    resetVerification();
                  }}
                  onPinReplaced={setStudentPin}
                  verified={verifiedStudent}
                  isVerifying={isVerifying}
                  error={identityError}
                  onVerify={() => void handleVerifyIdentity()}
                  disabled={isSubmitting}
                />
              </div>

              {/* Group Members (hanya tugas kelompok) */}
              {currentActiveAssignment?.isGroupTask && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                  <div>
                    <label className="block text-sm font-bold text-slate-900">
                      Anggota Kelompok <span className="text-[#8a0b26]">*</span>
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Masukkan NIM min 1 anggota sekelas selain perwakilan. Satu upload berlaku untuk semua anggota.
                    </p>
                  </div>

                  <GroupMemberInput
                    leaderNim={verifiedStudent?.nim ?? ""}
                    selectedNims={selectedGroupNims}
                    onChange={setSelectedGroupNims}
                    disabled={isSubmitting}
                  />
                </div>
              )}

              {/* Resubmission Warning Card */}
              {existingSubmission && (
                <div className="bg-amber-50/90 border border-amber-300/80 rounded-2xl p-4 sm:p-5 text-amber-950 space-y-2.5 shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-200/80 text-amber-800 flex items-center justify-center shrink-0 mt-0.5 shadow-inner">
                      <WarningCircle size={22} weight="fill" />
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <p className="font-bold text-sm text-amber-950">
                        Perhatian: Anda Sudah Mengumpulkan Tugas Ini Sebelumnya
                      </p>
                      <p className="text-slate-700 leading-relaxed">
                        Sistem mencatat Anda telah mengumpulkan tugas ini pada{" "}
                        <span className="font-semibold text-slate-900">
                          {new Date(existingSubmission.submittedAt).toLocaleString("id-ID", {
                            weekday: "long",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })} WIB
                        </span>{" "}
                        dengan berkas{" "}
                        <span className="font-mono font-semibold text-slate-900 bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200">
                          {existingSubmission.fileName}
                        </span>.
                      </p>
                      {existingSubmission.locked ? (
                        <p className="text-rose-800 font-semibold">
                          Laporan ini sudah divalidasi pengelola dan terkunci. Hubungi asisten praktikum bila perlu mengumpulkan ulang.
                        </p>
                      ) : (
                        <p className="text-amber-900 font-medium">
                          Jika Anda mengunggah berkas baru, berkas sebelumnya akan <strong className="underline">ditimpa (digantikan)</strong> dan pengumpulan tugas Anda akan diperbarui.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Quiz Bonus Banner */}
              {studentQuizRank > 0 && studentQuizBonus === 0 && (
                <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-4 sm:p-5 text-emerald-950 space-y-1.5 shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-200/80 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                      <Trophy size={22} weight="fill" />
                    </div>
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-sm text-emerald-950">
                        Selamat! Kamu Peringkat {studentQuizRank} Quiz Minggu Ini
                      </p>
                      <p className="leading-relaxed">
                        Kamu <strong>bebas laporan praktikum</strong> untuk tugas ini dan nilai
                        otomatis <strong>100 (tervalidasi resmi)</strong>. Tidak wajib mengunggah
                        berkas. Formulir di bawah tetap bisa dipakai kalau kamu tetap ingin
                        mengumpulkan laporan.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {studentQuizRank > 0 && studentQuizBonus > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 sm:p-5 text-blue-950 space-y-1.5 shadow-xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-200/80 text-blue-800 flex items-center justify-center shrink-0 mt-0.5">
                      <Trophy size={22} weight="fill" />
                    </div>
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-sm text-blue-950">
                        Kamu Peringkat {studentQuizRank} Quiz Minggu Ini (+{studentQuizBonus})
                      </p>
                      <p className="leading-relaxed">
                        Bonus <strong>+{studentQuizBonus} dari nilai akhir</strong>{" "}
                        (maks 100, tervalidasi resmi) akan diterapkan otomatis. Tetap unggah laporan
                        praktikum seperti biasa pada formulir di bawah.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Guidance & Template Download Card */}
              {prodiConfig.templateFile && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs">
                  <div className="flex items-start justify-between gap-4 flex-wrap sm:flex-nowrap">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md ${currentProdi === "informatika" ? "bg-rose-50 text-[#8a0b26] border border-rose-200" : "bg-blue-50 text-blue-700 border border-blue-200"} text-[10px] font-mono font-bold`}>
                          TEMPLATE RESMI
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          Microsoft Word (.docx) | {prodiConfig.templateFile.size}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {prodiConfig.templateFile.name.replace(".docx", "")}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {prodiConfig.reportFormatNote}
                      </p>
                    </div>

                    <a
                      href={prodiConfig.templateFile.url}
                      download={prodiConfig.templateFile.downloadName}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer w-full sm:w-auto"
                    >
                      <DownloadSimple size={16} weight="bold" />
                      <span>Download Template (DOCX)</span>
                    </a>
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 font-mono">
                      Struktur Wajib Laporan:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                      {prodiConfig.requiredComponents.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200/80"
                        >
                          <CheckCircle
                            size={15}
                            weight="fill"
                            className={`${currentProdi === "informatika" ? "text-[#8a0b26]" : "text-emerald-600"} shrink-0 mt-0.5`}
                          />
                          <span className="text-xs leading-snug text-slate-700">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Question 3: PDF File Upload */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-xs">
                <div>
                  <label className="block text-sm font-bold text-slate-900">
                    Berkas Pengumpulan (PDF atau ZIP) <span className="text-[#8a0b26]">*</span>
                  </label>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Unggah 1 berkas PDF atau ZIP berisi source code sesuai instruksi tugas (Maks. 25 MB)
                  </p>
                </div>

                <div className="relative border-2 border-dashed border-slate-300 hover:border-[#8a0b26] rounded-xl p-5 text-center cursor-pointer transition-colors bg-slate-50/60">
                  <input
                    type="file"
                    aria-label="Berkas laporan (PDF atau ZIP)"
                    accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed"
                    required
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        if (!/\.(pdf|zip)$/i.test(file.name)) {
                          setSubmitError("Berkas wajib berformat PDF atau ZIP (.pdf/.zip)!");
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
                    <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#fdf2f4] border border-[#fecdd3] text-left">
                      <div className="flex items-center gap-3 min-w-0">
                        <FilePdf size={28} className="text-[#8a0b26] shrink-0" weight="fill" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{pdfFile.name}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {Math.round(pdfFile.size / 1024)} KB - Berkas siap dikirim
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#8a0b26] font-semibold underline shrink-0">
                        Ganti File
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1.5 text-xs py-2">
                      <UploadSimple size={24} className="text-[#8a0b26]" />
                      <p className="font-semibold text-slate-800">Tambahkan File Laporan</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Pilih file PDF atau ZIP dari perangkat Anda (Maksimal 25 MB)
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Form Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !pdfFile || !verifiedStudent || !selectedAssignmentId || existingSubmission?.locked}
                  className={`px-8 py-3 rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${
                    existingSubmission
                      ? "bg-amber-600 hover:bg-amber-700 text-white shadow-amber-900/10"
                      : "bg-[#8a0b26] hover:bg-[#70091f] text-white"
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>{existingSubmission ? "Memperbarui Laporan..." : "Mengirim Laporan..."}</span>
                    </>
                  ) : (
                    <>
                      {existingSubmission ? (
                        <ArrowsClockwise size={16} weight="bold" />
                      ) : (
                        <UploadSimple size={16} weight="bold" />
                      )}
                      <span>
                        {existingSubmission ? "Kirim Ulang & Timpa Laporan" : "Kirim Laporan"}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedAssignmentId("");
                    clearIdentity();
                    setPdfFile(null);
                    setSubmitError("");
                    setIsTaskPreviewOpen(false);
                  }}
                  className="text-xs text-slate-600 hover:text-slate-800 px-3 py-2 cursor-pointer font-medium"
                >
                  Kosongkan formulir
                </button>
              </div>
            </form>
          </div>
        )}

        {/* VIEW 2: ASPRAK & DOSEN DASHBOARD */}
        {activePortal === "asprak" && asprakUser && (
          <div className="max-w-7xl mx-auto space-y-4">
            <div role="tablist" aria-label="Tampilan dashboard" className="flex gap-1.5 bg-white border border-slate-200 p-1.5 rounded-2xl w-fit shadow-xs">
              <button
                type="button"
                role="tab"
                aria-selected={dashboardView === "tugas"}
                onClick={() => setLocation(`/${currentProdi}?view=dashboard`)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  dashboardView === "tugas"
                    ? "bg-[#8a0b26] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Monitoring Tugas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={dashboardView === "onsite"}
                onClick={() => setLocation(`/${currentProdi}?view=dashboard&tab=onsite`)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  dashboardView === "onsite"
                    ? "bg-[#8a0b26] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Asesmen Onsite
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsNotificationsOpen(true)}
              className="mr-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Notifikasi
            </button>
            {isNotificationsOpen && <NotificationSettingsModal onClose={() => setIsNotificationsOpen(false)} />}
            {asprakUser.role === "admin" && (
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Akun Staf
              </button>
            )}
            {asprakUser.role === "admin" && (
              <button
                type="button"
                onClick={() => setIsAuditOpen(true)}
                className="ml-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Log Nilai
              </button>
            )}
            {isAuditOpen && asprakUser.role === "admin" && <AuditLogModal onClose={() => setIsAuditOpen(false)} />}
            {asprakUser.role === "admin" && (
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="ml-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Pengaturan
              </button>
            )}
            {isSettingsOpen && asprakUser.role === "admin" && <SettingsModal onClose={() => setIsSettingsOpen(false)} />}
            {isStaffModalOpen && asprakUser.role === "admin" && (
              <StaffAccountsModal currentUsername={asprakUser.username} onClose={() => setIsStaffModalOpen(false)} />
            )}

            <ErrorBoundary key={dashboardView}>
            {dashboardView === "tugas" ? (
              <AsprakDashboard
                assignments={assignments}
                dataVersion={dataVersion}
                currentUser={asprakUser}
                currentProdi={currentProdi || "informatika"}
                onNavigateHome={handleNavigateHome}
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
                onOpenManageStudents={(selectedClass) => {
                  setManageStudentsInitialClass(selectedClass || "");
                  setIsManageStudentsOpen(true);
                }}
                onRefresh={fetchData}
                quizBonus={quizBonus}
              />
            ) : (
              <OnsiteDashboard
                currentUser={asprakUser}
                currentProdi={currentProdi || "informatika"}
              />
            )}
            </ErrorBoundary>
          </div>
        )}
      </main>

      {/* ── Modals ── */}
      <SubmissionSuccessModal
        isOpen={!!successModalData}
        onClose={() => setSuccessModalData(null)}
        data={successModalData}
      />

      <ResubmitConfirmModal
        isOpen={isResubmitConfirmOpen}
        onClose={() => setIsResubmitConfirmOpen(false)}
        onConfirm={executeSubmission}
        studentName={selectedStudent?.name || ""}
        studentNim={selectedStudent?.nim || ""}
        assignmentTitle={activeAssignment?.title || ""}
        previousSubmittedAt={existingSubmission?.submittedAt || ""}
        previousFileName={existingSubmission?.fileName || ""}
        newFileName={pdfFile?.name || ""}
        isSubmitting={isSubmitting}
      />

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      <GradingModal
        isOpen={!!selectedSubmissionForGrade}
        onClose={() => setSelectedSubmissionForGrade(null)}
        submission={selectedSubmissionForGrade}
        onSaveGrade={handleSaveGrade}
        isBisnisDigital={currentProdi === "bisnis-digital"}
      />

      <ManageStudentsModal
        isOpen={isManageStudentsOpen}
        onClose={() => setIsManageStudentsOpen(false)}
        students={students}
        onRefresh={fetchData}
        initialClass={manageStudentsInitialClass || prodiConfig?.classes[0]}
        authorizedClasses={
          prodiConfig
            ? asprakUser &&
              asprakUser.assignedClasses &&
              !asprakUser.assignedClasses.includes("*") &&
              asprakUser.assignedClasses.some((cls) => prodiConfig.classes.includes(cls))
              ? asprakUser.assignedClasses.filter((cls) => prodiConfig.classes.includes(cls))
              : prodiConfig.classes
            : undefined
        }
      />

      <AssignmentModal
        isOpen={isAssignmentModalOpen}
        onClose={() => setIsAssignmentModalOpen(false)}
        assignment={editingAssignment}
        onRefresh={fetchData}
        currentProdi={currentProdi || "informatika"}
        availableClasses={
          asprakUser && asprakUser.assignedClasses && !asprakUser.assignedClasses.includes("*")
            ? asprakUser.assignedClasses
            : undefined
        }
      />

      {/* ── Minimal Footer ── */}
      <footer className="mt-auto border-t border-slate-200 py-6 text-center text-xs text-slate-600 font-mono">
        {prodiConfig
          ? `Praktikum ${prodiConfig.courseName} - ${prodiConfig.name}`
          : "Portal Resmi Praktikum Mandiri Mahasiswa"}
        {" · "}Semester {activeSemester}
      </footer>
    </div>
  );
}
