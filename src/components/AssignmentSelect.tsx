import React, { useState, useRef, useEffect } from "react";
import { Check, CaretDown, CalendarBlank } from "@phosphor-icons/react";
import { AssignmentItem } from "./AssignmentModal";

interface AssignmentSelectProps {
  assignments: AssignmentItem[];
  selectedAssignmentId: string;
  onSelect: (assignment: AssignmentItem) => void;
  disabled?: boolean;
}

export const AssignmentSelect: React.FC<AssignmentSelectProps> = ({
  assignments,
  selectedAssignmentId,
  onSelect,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedAssignment = assignments.find((a) => a.id === selectedAssignmentId);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-white border rounded-xl px-4 py-3 text-left flex items-center justify-between transition-all ${
          isOpen
            ? "border-[#8a0b26] ring-2 ring-[#8a0b26]/20"
            : "border-slate-300 hover:border-slate-400"
        } ${disabled ? "opacity-50 cursor-not-allowed bg-slate-100" : "cursor-pointer shadow-xs"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#fdf2f4] flex items-center justify-center text-[#8a0b26] shrink-0">
            <CalendarBlank size={18} weight="bold" />
          </div>
          {selectedAssignment ? (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {selectedAssignment.title}
              </p>
              <p className="text-xs font-mono text-[#8a0b26]">
                Week {selectedAssignment.week} - Batas: {new Date(selectedAssignment.deadline).toLocaleDateString("id-ID", {
                  timeZone: "Asia/Jakarta",
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                })} ({new Date(selectedAssignment.deadline).toLocaleTimeString("id-ID", {
                  timeZone: "Asia/Jakarta",
                  hour: "2-digit",
                  minute: "2-digit",
                })} WIB)
              </p>
            </div>
          ) : (
            <span className="text-xs sm:text-sm text-slate-500 font-medium truncate">
              Pilih pekan tugas praktikum...
            </span>
          )}
        </div>
        <CaretDown
          size={18}
          className={`text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-40 mt-2 w-full bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          <div className="p-2.5 border-b border-slate-100 bg-slate-50 text-[11px] font-mono text-slate-500 font-semibold uppercase tracking-wider">
            Daftar Tugas Pekanan Aktif
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {assignments.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Belum ada tugas pekanan yang dibuka.
              </div>
            ) : (
              assignments.map((asg) => {
                const isSelected = asg.id === selectedAssignmentId;
                return (
                  <button
                    key={asg.id}
                    type="button"
                    onClick={() => {
                      onSelect(asg);
                      setIsOpen(false);
                    }}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#fdf2f4] text-[#8a0b26]"
                        : "hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-mono font-bold">
                          Week {asg.week}
                        </span>
                        <p
                          className={`text-xs truncate ${
                            isSelected ? "font-bold text-[#8a0b26]" : "font-semibold text-slate-900"
                          }`}
                        >
                          {asg.title}
                        </p>
                      </div>
                      <p className="text-[11px] font-mono text-amber-700 mt-1">
                        Batas Waktu: {new Date(asg.deadline).toLocaleDateString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          weekday: "long",
                          day: "numeric",
                          month: "short",
                        })} ({new Date(asg.deadline).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })} WIB)
                      </p>
                    </div>

                    {isSelected && (
                      <Check size={18} className="text-[#8a0b26] shrink-0" weight="bold" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
