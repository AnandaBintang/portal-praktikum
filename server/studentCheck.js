/**
 * Student-facing recap: which assignments a student has not submitted yet, and
 * the grades that have been validated by an assistant.
 *
 * Kept free of HTTP and file access so it can be tested directly.
 */
import { filterAssignmentsForStudent } from "./authLogic.js";

export const CHECK_STATUS = {
  GRADED: "graded",
  PENDING: "pending",
  OPEN: "open",
  LATE: "late",
};

// Class names carry the study program; students.json does not store it.
const CLASS_PRODI = {
  "IF-50-REG-04": "informatika",
  "05-01": "bisnis-digital",
  "05-02": "bisnis-digital",
  "05-05": "bisnis-digital",
};

export function prodiForClass(studentClass) {
  return CLASS_PRODI[String(studentClass || "").trim()] || null;
}

function submittedBy(submission, nim) {
  if (String(submission.studentNim || "").trim() === nim) return true;
  if (!Array.isArray(submission.groupMembers)) return false;
  return submission.groupMembers.some((m) => String(m?.nim || "").trim() === nim);
}

function deadlinePassed(deadline, now) {
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() < now.getTime();
}

function daysLate(deadline, now) {
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return 0;
  const diff = now.getTime() - date.getTime();
  return diff <= 0 ? 0 : Math.floor(diff / 86400000);
}

/**
 * buildStudentCheck returns { found: false } when the NIM is unknown, otherwise
 * the student identity, a summary and one item per assignment for that class.
 */
export function buildStudentCheck({ students = [], assignments = [], submissions = [], nim, now = new Date() }) {
  const wanted = String(nim || "").trim();
  const student = students.find((s) => String(s.nim || "").trim() === wanted);
  if (!student) return { found: false };

  const prodi = prodiForClass(student.class);
  const relevant = filterAssignmentsForStudent(assignments, prodi, student.class);

  const items = relevant.map((asg) => {
    const submission = submissions.find(
      (s) => s.assignmentId === asg.id && submittedBy(s, wanted)
    );

    const base = {
      assignmentId: asg.id,
      week: typeof asg.week === "number" ? asg.week : null,
      title: asg.title || asg.id,
      course: asg.course || "",
      deadline: asg.deadline || null,
      isGroupTask: Boolean(asg.isGroupTask),
      score: null,
      feedback: null,
      submittedAt: null,
      fileName: null,
      gradedAt: null,
      daysLate: 0,
    };

    if (!submission) {
      const late = deadlinePassed(asg.deadline, now);
      return {
        ...base,
        status: late ? CHECK_STATUS.LATE : CHECK_STATUS.OPEN,
        daysLate: late ? daysLate(asg.deadline, now) : 0,
      };
    }

    // Only a validated grade is shown. A draft stays internal so the student is
    // never shown a number that an assistant may still change.
    const validated = submission.isValidated === true && submission.finalScore !== null && submission.finalScore !== undefined;

    return {
      ...base,
      status: validated ? CHECK_STATUS.GRADED : CHECK_STATUS.PENDING,
      score: validated ? Number(submission.finalScore) : null,
      feedback: validated ? submission.feedback || null : null,
      submittedAt: submission.submittedAt || null,
      fileName: submission.fileName || null,
      gradedAt: validated ? submission.gradedAt || null : null,
      daysLate: Number(submission.daysLate || 0),
    };
  });

  items.sort((a, b) => {
    const weekA = a.week === null ? Number.MAX_SAFE_INTEGER : a.week;
    const weekB = b.week === null ? Number.MAX_SAFE_INTEGER : b.week;
    if (weekA !== weekB) return weekA - weekB;
    return String(a.deadline || "").localeCompare(String(b.deadline || ""));
  });

  const count = (status) => items.filter((i) => i.status === status).length;
  const graded = items.filter((i) => i.status === CHECK_STATUS.GRADED);
  const average = graded.length
    ? Math.round((graded.reduce((sum, i) => sum + i.score, 0) / graded.length) * 10) / 10
    : null;

  return {
    found: true,
    student: {
      nim: String(student.nim || "").trim(),
      name: student.name || "",
      class: student.class || "",
      prodi,
    },
    summary: {
      total: items.length,
      graded: count(CHECK_STATUS.GRADED),
      pending: count(CHECK_STATUS.PENDING),
      open: count(CHECK_STATUS.OPEN),
      late: count(CHECK_STATUS.LATE),
      submitted: count(CHECK_STATUS.GRADED) + count(CHECK_STATUS.PENDING),
      notSubmitted: count(CHECK_STATUS.OPEN) + count(CHECK_STATUS.LATE),
      average,
    },
    items,
  };
}
