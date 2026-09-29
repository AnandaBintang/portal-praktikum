import React, { useState, useMemo, useEffect } from "react";
import {
  FileText,
  CheckCircle,
  Clock,
  WarningCircle,
  FilePdf,
  Plus,
  Users,
  DownloadSimple,
  PencilSimple,
  Trash,
  ArrowSquareOut,
  Robot,
  ArrowLeft,
} from "@phosphor-icons/react";
import { Student } from "./StudentSelect";
import { AssignmentItem } from "./AssignmentModal";
import { SubmissionItem } from "./GradingModal";
import { ProdiType, PRODI_CONFIGS } from "../types/prodi";

interface AsprakDashboardProps {
  students: Student[];
  assignments: AssignmentItem[];
  submissions: SubmissionItem[];
  currentUser?: {
    username: string;
    name: string;
    role: string;
    assignedClasses?: string[];
    prodi?: string[];
  } | null;
  onOpenGradingModal: (submission: SubmissionItem) => void;
  onOpenNewAssignment: () => void;
  onEditAssignment: (asg: AssignmentItem) => void;
  onDeleteAssignment: (id: string) => void;
  onOpenManageStudents: () => void;
  onRefresh: () => void;
  currentProdi?: ProdiType;
  onNavigateHome?: () => void;
}

export const AsprakDashboard: React.FC<AsprakDashboardProps> = ({
  students,
  assignments,
  submissions,
  currentUser,
  onOpenGradingModal,
  onOpenNewAssignment,
  onEditAssignment,
  onDeleteAssignment,
  onOpenManageStudents,
  onRefresh,
  currentProdi = "informatika",
  onNavigateHome,
}) => {
  const prodiConfig = PRODI_CONFIGS[currentProdi];

  // User's authorized classes in this prodi
  const userAuthorizedClasses = useMemo(() => {
    if (!currentUser || !currentUser.assignedClasses || currentUser.assignedClasses.includes("*")) {
      return prodiConfig.classes;
    }
    return prodiConfig.classes.filter((c) => currentUser.assignedClasses?.includes(c));
  }, [currentUser, prodiConfig]);

  // Filter assignments authorized for this user
  const authorizedAssignments = useMemo(() => {
    return assignments.filter((asg) => {
      if (asg.prodi && asg.prodi !== currentProdi) return false;
      if (asg.targetClasses && Array.isArray(asg.targetClasses)) {
        if (asg.targetClasses.includes("*")) return true;
        return asg.targetClasses.some((cls) => userAuthorizedClasses.includes(cls));
      }
      return true;
    });
  }, [assignments, currentProdi, userAuthorizedClasses]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(
    authorizedAssignments[0]?.id || "ALL"
  );
  const [filterStatus, setFilterStatus] = useState<
    "ALL" | "SUBMITTED" | "NOT_SUBMITTED" | "LATE" | "AI_INDICATED"
  >("ALL");
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Update selectedAssignmentId if current selection is invalid
  useEffect(() => {
    if (selectedAssignmentId !== "ALL" && !authorizedAssignments.some((a) => a.id === selectedAssignmentId)) {
      setSelectedAssignmentId(authorizedAssignments[0]?.id || "ALL");
    }
  }, [authorizedAssignments, selectedAssignmentId]);

  const activeAssignment = authorizedAssignments.find((a) => a.id === selectedAssignmentId);

  // Filter students belonging to this prodi and matching authorized, active assignment, and selected class filter
  const prodiStudents = useMemo(() => {
    return students.filter((s) => {
      const isProdiMatch = prodiConfig.classes.includes(s.class);
      const isAuthorized = userAuthorizedClasses.includes(s.class);
      const isClassMatch = filterClass === "ALL" || s.class === filterClass;

      let isAssignmentMatch = true;
      if (
        activeAssignment &&
        activeAssignment.targetClasses &&
        Array.isArray(activeAssignment.targetClasses) &&
        !activeAssignment.targetClasses.includes("*")
      ) {
        isAssignmentMatch = activeAssignment.targetClasses.includes(s.class);
      }

      return isProdiMatch && isAuthorized && isClassMatch && isAssignmentMatch;
    });
  }, [students, prodiConfig, userAuthorizedClasses, filterClass, activeAssignment]);

  // Combine students and submissions for comprehensive monitoring matrix
  const monitoringRows = useMemo(() => {
    return prodiStudents.map((std) => {
      const sub = submissions.find(
        (s) =>
          (selectedAssignmentId === "ALL" || s.assignmentId === selectedAssignmentId) &&
          s.studentNim === std.nim
      );

      const isSubmitted = !!sub;
      const isLate = sub ? sub.isLate : false;

      return {
        student: std,
        submission: sub || null,
        isSubmitted,
        isLate,
      };
    });
  }, [prodiStudents, submissions, selectedAssignmentId]);

  // Filter rows
  const filteredRows = useMemo(() => {
    return monitoringRows.filter((row) => {
      const matchQuery =
        row.student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.student.nim.includes(searchQuery);

      let matchStatus = true;
      if (filterStatus === "SUBMITTED") matchStatus = row.isSubmitted;
      else if (filterStatus === "NOT_SUBMITTED") matchStatus = !row.isSubmitted;
      else if (filterStatus === "LATE") matchStatus = row.isLate;
      else if (filterStatus === "AI_INDICATED") matchStatus = Boolean(row.submission?.isAiIndicated);

      return matchQuery && matchStatus;
    });
  }, [monitoringRows, searchQuery, filterStatus]);

  // Statistics
  const totalStudents = prodiStudents.length;
  const totalSubmitted = monitoringRows.filter((r) => r.isSubmitted).length;
  const totalNotSubmitted = totalStudents - totalSubmitted;
  const totalLate = monitoringRows.filter((r) => r.isLate).length;
  const totalAiIndicated = monitoringRows.filter((r) => r.submission?.isAiIndicated).length;
  const submissionRate = totalStudents > 0 ? Math.round((totalSubmitted / totalStudents) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* ── Top Header Actions Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-[#fdf2f4] text-[#8a0b26] border border-[#fecdd3] text-[10px] font-mono font-bold">
              AI 9ROUTER CONNECTED
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono font-bold">
              {prodiConfig.name.toUpperCase()}
            </span>
            {currentUser && (
              <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold uppercase">
                {currentUser.role}: {currentUser.name}
              </span>
            )}
            <span className="text-xs font-mono text-slate-500">
              Kelas Diampu: {userAuthorizedClasses.join(", ")}
            </span>
          </div>
          <h2 className="font-display font-extrabold text-xl text-slate-900 mt-1">
            Dashboard Monitoring & Auto-Grading Praktikum
          </h2>
          <p className="text-xs text-slate-500">
            Mata Kuliah: Algoritma & Pemrograman 1 ({prodiConfig.name})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onNavigateHome && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <ArrowLeft size={14} weight="bold" />
              <span>Menu Utama</span>
            </button>
          )}

          <button
            onClick={onOpenNewAssignment}
            className="px-3.5 py-2 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={16} weight="bold" />
            <span>Tugas Baru</span>
          </button>

          <button
            onClick={onOpenManageStudents}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Users size={16} weight="bold" />
            <span>Kelola Mahasiswa ({students.length})</span>
          </button>

          <a
            href={`/api/rekap/csv?prodi=${currentProdi}&class=${filterClass}`}
            download
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <DownloadSimple size={16} weight="bold" />
            <span>Unduh Rekap CSV</span>
          </a>
        </div>
      </div>

      {/* ── KPI Metric Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Total Mahasiswa</span>
            <Users size={16} className="text-[#8a0b26]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900">{totalStudents}</div>
          <p className="text-[11px] text-slate-500">
            Terdaftar di kelas{" "}
            {activeAssignment &&
            activeAssignment.targetClasses &&
            !activeAssignment.targetClasses.includes("*")
              ? activeAssignment.targetClasses.join(", ")
              : filterClass === "ALL"
              ? userAuthorizedClasses.join(", ")
              : filterClass}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Sudah Mengumpulkan</span>
            <CheckCircle size={16} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-600">
            {totalSubmitted} <span className="text-xs font-normal text-slate-500">({submissionRate}%)</span>
          </div>
          <p className="text-[11px] text-slate-500">Laporan PDF terunggah</p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Belum Mengumpulkan</span>
            <WarningCircle size={16} className="text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-600">{totalNotSubmitted}</div>
          <p className="text-[11px] text-slate-500">Menunggu submission</p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1 shadow-xs">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase">
            <span>Keterlambatan</span>
            <Clock size={16} className="text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-rose-600">{totalLate}</div>
          <p className="text-[11px] text-slate-500">Dikenakan penalti -5/hari</p>
        </div>
      </div>

      {/* ── Assignment Filter & Selector Tabs ── */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <span className="text-xs font-mono font-bold uppercase text-slate-600 tracking-wider">
            PILIH TUGAS PEKANAN (WEEK):
          </span>

          {activeAssignment && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onEditAssignment(activeAssignment)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <PencilSimple size={14} />
                <span>Edit Tugas</span>
              </button>
              <button
                onClick={() => onDeleteAssignment(activeAssignment.id)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 flex items-center gap-1 cursor-pointer"
              >
                <Trash size={14} />
                <span>Hapus</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {authorizedAssignments.map((asg) => {
            const isSelected = asg.id === selectedAssignmentId;
            return (
              <button
                key={asg.id}
                onClick={() => setSelectedAssignmentId(asg.id)}
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all text-left border cursor-pointer ${
                  isSelected
                    ? "bg-[#8a0b26] text-white border-[#8a0b26] shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono opacity-80">Week {asg.week}</span>
                  {asg.targetClasses && (
                    <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                      isSelected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                    }`}>
                      {asg.targetClasses.includes("*") ? "Semua Kelas" : asg.targetClasses.join(", ")}
                    </span>
                  )}
                </div>
                <p className="font-bold text-xs whitespace-nowrap mt-0.5">{asg.title}</p>
              </button>
            );
          })}
        </div>

        {activeAssignment && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="font-bold text-slate-900 text-sm">{activeAssignment.title}</span>
              <span className="font-mono text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px]">
                Due Date: {new Date(activeAssignment.deadline).toLocaleString("id-ID", {
                  timeZone: "Asia/Jakarta",
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })} WIB
              </span>
            </div>
            <p className="text-slate-600 leading-relaxed whitespace-pre-line text-[11px]">
              {activeAssignment.description}
            </p>
            {activeAssignment.attachmentUrl && (
              <a
                href={activeAssignment.attachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#8a0b26] hover:underline font-mono text-[11px] pt-1"
              >
                <FilePdf size={16} weight="fill" className="text-rose-600" />
                <span>Unduh Berkas Lampiran Soal</span>
                <ArrowSquareOut size={12} />
              </a>
            )}
          </div>
        )}
      </div>

      {/* ── Submissions Monitoring Table ── */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-extrabold text-base text-slate-900">
              Matriks Pengumpulan Laporan & Nilai
            </h3>
            <p className="text-xs text-slate-500">
              Menampilkan {filteredRows.length} mahasiswa untuk {activeAssignment?.title || "Semua Tugas"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="Cari mahasiswa / NIM..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white focus:ring-1 focus:ring-[#8a0b26] w-48 font-sans"
            />

            {userAuthorizedClasses.length > 1 && (
              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white cursor-pointer font-mono"
              >
                <option value="ALL">Semua Kelas ({userAuthorizedClasses.join(", ")})</option>
                {userAuthorizedClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#8a0b26] focus:bg-white cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              <option value="SUBMITTED">Sudah Kumpul ({totalSubmitted})</option>
              <option value="NOT_SUBMITTED">Belum Kumpul ({totalNotSubmitted})</option>
              <option value="LATE">Terlambat ({totalLate})</option>
              <option value="AI_INDICATED">AI Indicated ({totalAiIndicated})</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-mono text-[11px] border-b border-slate-200">
                <th className="py-3 px-4">NIM</th>
                <th className="py-3 px-4">NAMA MAHASISWA</th>
                <th className="py-3 px-4">STATUS PENGUMPULAN</th>
                <th className="py-3 px-4">WAKTU KUMPUL</th>
                <th className="py-3 px-4">BERKAS PDF</th>
                <th className="py-3 px-4">DRAFT AI</th>
                <th className="py-3 px-4">NILAI AKHIR</th>
                <th className="py-3 px-4 text-right">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Tidak ada mahasiswa yang sesuai dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const sub = row.submission;
                  return (
                    <tr key={row.student.nim} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                        {row.student.nim}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-900 block">{row.student.name}</span>
                          {sub?.isAiIndicated && (
                            <span
                              title={sub.aiIndicatedReason || "Laporan dan/atau kode terindikasi digenerate AI"}
                              className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-mono font-bold shrink-0"
                            >
                              AI Indicated
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">{row.student.class}</span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {!row.isSubmitted ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-mono font-semibold">
                            Belum Kumpul
                          </span>
                        ) : row.isLate ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-mono font-bold">
                            Terlambat {sub?.daysLate}h (-{sub?.penaltyPoints})
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono font-bold">
                            Tepat Waktu
                          </span>
                        )}
                      </td>

                      {/* Waktu Kumpul */}
                      <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                        {sub
                          ? new Date(sub.submittedAt).toLocaleString("id-ID", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "-"}
                      </td>

                      {/* Berkas PDF */}
                      <td className="py-3 px-4">
                        {sub ? (
                          <a
                            href={sub.filePath}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#8a0b26] hover:underline font-mono text-[11px] truncate max-w-[140px]"
                            title={sub.fileName}
                          >
                            <FilePdf size={15} className="text-rose-600 shrink-0" weight="fill" />
                            <span className="truncate">{sub.fileName}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400 font-mono">-</span>
                        )}
                      </td>

                      {/* Draft AI Score */}
                      <td className="py-3 px-4 font-mono">
                        {sub?.rawScore !== undefined ? (
                          <div className="flex items-center gap-1.5">
                            <Robot size={15} className="text-[#8a0b26]" />
                            <span className="text-slate-700 font-bold">{sub.rawScore}</span>
                            {sub.penaltyPoints > 0 && (
                              <span className="text-[10px] text-rose-600">(-{sub.penaltyPoints})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Final Score */}
                      <td className="py-3 px-4 font-mono">
                        {sub?.finalScore !== undefined ? (
                          <div className="space-y-0.5">
                            <span
                              className={`text-base font-extrabold ${
                                sub.finalScore < 60 ? "text-rose-600" : "text-emerald-700"
                              }`}
                            >
                              {sub.finalScore}
                            </span>
                            {sub.finalScore < 60 && (
                              <span className="block text-[9px] font-bold text-rose-700 bg-rose-100 border border-rose-200 px-1.5 py-0.2 rounded w-fit uppercase">
                                Remidi
                              </span>
                            )}
                            {currentProdi === "bisnis-digital" && sub.finalScore >= 60 && (
                              <span className="block text-[9px] font-semibold text-slate-500 font-sans">
                                {sub.finalScore >= 86
                                  ? "Sangat Baik"
                                  : sub.finalScore >= 71
                                  ? "Baik"
                                  : "Cukup"}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-sm font-semibold text-slate-400 font-mono">0</span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        {sub ? (
                          <button
                            onClick={() => onOpenGradingModal(sub)}
                            className="px-3 py-1 rounded-xl bg-[#8a0b26] hover:bg-[#70091f] text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
                          >
                            Review & Nilai
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-mono">N/A</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
