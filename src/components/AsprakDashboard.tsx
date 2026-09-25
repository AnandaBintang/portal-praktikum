import React, { useState, useMemo } from "react";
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
  Funnel,
  Sparkle,
  Robot,
} from "@phosphor-icons/react";
import { Student } from "./StudentSelect";
import { AssignmentItem } from "./AssignmentModal";
import { SubmissionItem } from "./GradingModal";

interface AsprakDashboardProps {
  students: Student[];
  assignments: AssignmentItem[];
  submissions: SubmissionItem[];
  onOpenGradingModal: (submission: SubmissionItem) => void;
  onOpenNewAssignment: () => void;
  onEditAssignment: (asg: AssignmentItem) => void;
  onDeleteAssignment: (id: string) => void;
  onOpenManageStudents: () => void;
  onRefresh: () => void;
}

export const AsprakDashboard: React.FC<AsprakDashboardProps> = ({
  students,
  assignments,
  submissions,
  onOpenGradingModal,
  onOpenNewAssignment,
  onEditAssignment,
  onDeleteAssignment,
  onOpenManageStudents,
  onRefresh,
}) => {
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(
    assignments[0]?.id || "ALL"
  );
  const [filterStatus, setFilterStatus] = useState<"ALL" | "SUBMITTED" | "NOT_SUBMITTED" | "LATE">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const activeAssignment = assignments.find((a) => a.id === selectedAssignmentId);

  // Combine students and submissions for comprehensive monitoring matrix
  const monitoringRows = useMemo(() => {
    return students.map((std) => {
      // Find submission for current selected assignment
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
  }, [students, submissions, selectedAssignmentId]);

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

      return matchQuery && matchStatus;
    });
  }, [monitoringRows, searchQuery, filterStatus]);

  // Statistics
  const totalStudents = students.length;
  const totalSubmitted = monitoringRows.filter((r) => r.isSubmitted).length;
  const totalNotSubmitted = totalStudents - totalSubmitted;
  const totalLate = monitoringRows.filter((r) => r.isLate).length;
  const submissionRate = totalStudents > 0 ? Math.round((totalSubmitted / totalStudents) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* ── Top Header Actions Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0f172a] border border-[#334155] p-5 rounded-3xl shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
              AI 9ROUTER CONNECTED
            </span>
            <span className="text-xs font-mono text-slate-400">Kelas: IF-50-REG-04</span>
          </div>
          <h2 className="font-display font-extrabold text-xl text-white mt-1">
            Dashboard Monitoring & Auto-Grading Praktikum
          </h2>
          <p className="text-xs text-slate-400">
            Mata Kuliah: Algoritma & Pemrograman 1 (Golang Fundamental)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onOpenNewAssignment}
            className="px-3.5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={16} weight="bold" />
            <span>Tugas Baru</span>
          </button>

          <button
            onClick={onOpenManageStudents}
            className="px-3.5 py-2 rounded-xl bg-[#1e293b] hover:bg-[#243247] text-white font-semibold text-xs border border-[#334155] transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Users size={16} />
            <span>Kelola Mahasiswa ({students.length})</span>
          </button>

          <a
            href="/api/rekap/csv"
            download
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <DownloadSimple size={16} weight="bold" />
            <span>Unduh Rekap CSV</span>
          </a>
        </div>
      </div>

      {/* ── KPI Metric Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-[#0f172a] border border-[#334155] space-y-1">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400 uppercase">
            <span>Total Mahasiswa</span>
            <Users size={16} className="text-[#38bdf8]" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-white">{totalStudents}</div>
          <p className="text-[11px] text-slate-500">Terdaftar di kelas IF-50-REG-04</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f172a] border border-[#334155] space-y-1">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400 uppercase">
            <span>Sudah Mengumpulkan</span>
            <CheckCircle size={16} className="text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-400">
            {totalSubmitted} <span className="text-xs font-normal text-slate-400">({submissionRate}%)</span>
          </div>
          <p className="text-[11px] text-slate-500">Laporan PDF terunggah</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f172a] border border-[#334155] space-y-1">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400 uppercase">
            <span>Belum Mengumpulkan</span>
            <WarningCircle size={16} className="text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-amber-400">{totalNotSubmitted}</div>
          <p className="text-[11px] text-slate-500">Menunggu submission</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f172a] border border-[#334155] space-y-1">
          <div className="flex justify-between items-center text-[10px] font-mono text-slate-400 uppercase">
            <span>Keterlambatan</span>
            <Clock size={16} className="text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-rose-400">{totalLate}</div>
          <p className="text-[11px] text-slate-500">Dikenakan penalti -5/hari</p>
        </div>
      </div>

      {/* ── Assignment Filter & Selector Tabs ── */}
      <div className="bg-[#0f172a] border border-[#334155] rounded-3xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1e293b] pb-3">
          <span className="text-xs font-mono font-bold uppercase text-slate-400 tracking-wider">
            PILIH MODUL PRAKTIKUM:
          </span>

          {activeAssignment && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onEditAssignment(activeAssignment)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-[#1e293b] hover:bg-[#243247] flex items-center gap-1 cursor-pointer"
              >
                <PencilSimple size={14} />
                <span>Edit Modul</span>
              </button>
              <button
                onClick={() => onDeleteAssignment(activeAssignment.id)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 flex items-center gap-1 cursor-pointer"
              >
                <Trash size={14} />
                <span>Hapus</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {assignments.map((asg) => {
            const isSelected = asg.id === selectedAssignmentId;
            return (
              <button
                key={asg.id}
                onClick={() => setSelectedAssignmentId(asg.id)}
                className={`px-4 py-2.5 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all text-left border cursor-pointer ${
                  isSelected
                    ? "bg-[#0284c7] text-white border-[#0284c7] shadow-sm"
                    : "bg-[#090d16] text-slate-300 border-[#1e293b] hover:border-slate-500"
                }`}
              >
                <p className="text-[10px] font-mono opacity-80">Pekan {asg.week}</p>
                <p className="font-bold text-xs whitespace-nowrap">{asg.title}</p>
              </button>
            );
          })}
        </div>

        {activeAssignment && (
          <div className="p-4 rounded-2xl bg-[#090d16] border border-[#1e293b] text-xs space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="font-bold text-white text-sm">{activeAssignment.title}</span>
              <span className="font-mono text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full text-[11px]">
                Due Date: {new Date(activeAssignment.deadline).toLocaleString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })} WIB
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed whitespace-pre-line text-[11px]">
              {activeAssignment.description}
            </p>
            {activeAssignment.attachmentUrl && (
              <a
                href={activeAssignment.attachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#38bdf8] hover:underline font-mono text-[11px] pt-1"
              >
                <FilePdf size={16} weight="fill" className="text-rose-400" />
                <span>Unduh Berkas Lampiran Soal</span>
                <ArrowSquareOut size={12} />
              </a>
            )}
          </div>
        )}
      </div>

      {/* ── Submissions Monitoring Table ── */}
      <div className="bg-[#0f172a] border border-[#334155] rounded-3xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-extrabold text-base text-white">
              Matriks Pengumpulan Laporan & Nilai
            </h3>
            <p className="text-xs text-slate-400">
              Menampilkan {filteredRows.length} mahasiswa untuk {activeAssignment?.title || "Semua Tugas"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="Cari mahasiswa / NIM..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#090d16] border border-[#334155] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#38bdf8] w-48 font-sans"
            />

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-[#090d16] border border-[#334155] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-[#38bdf8]"
            >
              <option value="ALL">Semua Status</option>
              <option value="SUBMITTED">Sudah Kumpul</option>
              <option value="NOT_SUBMITTED">Belum Kumpul</option>
              <option value="LATE">Terlambat</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#1e293b]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#090d16] text-slate-400 font-mono text-[11px] border-b border-[#1e293b]">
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
            <tbody className="divide-y divide-[#1e293b]">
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
                    <tr key={row.student.nim} className="hover:bg-[#162238] transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-300">
                        {row.student.nim}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-white block">{row.student.name}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{row.student.class}</span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {!row.isSubmitted ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 text-[10px] font-mono font-semibold">
                            Belum Kumpul
                          </span>
                        ) : row.isLate ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold">
                            Terlambat {sub?.daysLate}h (-{sub?.penaltyPoints})
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
                            Tepat Waktu
                          </span>
                        )}
                      </td>

                      {/* Waktu Kumpul */}
                      <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">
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
                            className="inline-flex items-center gap-1 text-[#38bdf8] hover:underline font-mono text-[11px] truncate max-w-[140px]"
                            title={sub.fileName}
                          >
                            <FilePdf size={15} className="text-rose-400 shrink-0" weight="fill" />
                            <span className="truncate">{sub.fileName}</span>
                          </a>
                        ) : (
                          <span className="text-slate-600 font-mono">-</span>
                        )}
                      </td>

                      {/* Draft AI Score */}
                      <td className="py-3 px-4 font-mono">
                        {sub?.rawScore !== undefined ? (
                          <div className="flex items-center gap-1.5">
                            <Robot size={15} className="text-[#38bdf8]" />
                            <span className="text-slate-300 font-bold">{sub.rawScore}</span>
                            {sub.penaltyPoints > 0 && (
                              <span className="text-[10px] text-rose-400">(-{sub.penaltyPoints})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>

                      {/* Final Score */}
                      <td className="py-3 px-4 font-mono">
                        {sub?.finalScore !== undefined ? (
                          <span className="text-base font-extrabold text-emerald-400">
                            {sub.finalScore}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        {sub ? (
                          <button
                            onClick={() => onOpenGradingModal(sub)}
                            className="px-3 py-1 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
                          >
                            Review & Nilai
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-600 font-mono">N/A</span>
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
