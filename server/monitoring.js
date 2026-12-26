/** Tabel monitoring dashboard: satu halaman mahasiswa sekelas beserta pengumpulannya untuk satu tugas. */
import { getPool } from "./db.js";
import { submissionFromRow } from "./mysqlRead.js";

const STATUS_FILTERS = {
  ALL: "",
  PENDING_REVIEW: "sub.id IS NOT NULL AND sub.is_validated = 0",
  VALIDATED: "sub.is_validated = 1",
  SUBMITTED: "sub.id IS NOT NULL",
  NOT_SUBMITTED: "sub.id IS NULL",
  LATE: "sub.is_late = 1",
  AI_INDICATED: "sub.is_ai_indicated = 1",
  QUIZ_BONUS: "sub.quiz_rank > 0",
  GROUP: "sub.group_id <> ''",
};
const SORTS = {
  name: "s.name, s.nim",
  nim: "s.nim",
  submitted: "sub.submitted_at DESC, s.name",
  score: "COALESCE(sub.final_score, sub.draft_score) DESC, s.name",
};
const FROM = "FROM students s LEFT JOIN submissions sub ON sub.student_nim = s.nim AND sub.assignment_id = ? WHERE s.class = ?";

const clamp = (value, fallback, max) => Math.min(max, Math.max(1, Number.parseInt(value, 10) || fallback));

export async function countStudentsByClass() {
  const [rows] = await getPool().query("SELECT class, COUNT(*) AS n FROM students GROUP BY class");
  return Object.fromEntries(rows.map((r) => [r.class, Number(r.n)]));
}

/** Jumlah pengumpulan per tugas dan kelas. */
export async function countSubmissions() {
  const [rows] = await getPool().query(
    "SELECT assignment_id AS assignmentId, student_class AS studentClass, COUNT(*) AS total, SUM(status = 'GRADED') AS graded FROM submissions GROUP BY assignment_id, student_class"
  );
  return rows.map((r) => ({ ...r, total: Number(r.total), graded: Number(r.graded) }));
}

/** Null bila status atau urutan tidak dikenal. */
export async function loadMonitoringPage({ studentClass, assignmentId = "", status = "ALL", sort = "name", q = "", page, pageSize }) {
  if (!Object.hasOwn(STATUS_FILTERS, status) || !Object.hasOwn(SORTS, sort)) return null;
  const size = clamp(pageSize, 25, 100);
  const base = [String(assignmentId), String(studentClass)];
  const where = [FROM];
  const params = [...base];
  if (STATUS_FILTERS[status]) where.push(STATUS_FILTERS[status]);
  const needle = String(q).trim().slice(0, 100);
  if (needle) {
    where.push("(s.name LIKE ? OR s.nim LIKE ?)");
    const like = `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
    params.push(like, like);
  }
  const sql = where.join(" AND ");
  const pool = getPool();

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const current = Math.min(clamp(page, 1, 1e9), Math.max(1, Math.ceil(total / size)));
  const [rows] = await pool.query(
    `SELECT sub.*, s.nim AS std_nim, s.name AS std_name, s.class AS std_class ${sql} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`,
    [...params, size, (current - 1) * size]
  );
  // Ringkasan mencakup seluruh kelas, tidak terpengaruh pencarian, filter, maupun halaman.
  const counts = Object.entries(STATUS_FILTERS)
    .filter(([, condition]) => condition)
    .map(([name, condition]) => `COALESCE(SUM(${condition}), 0) AS \`${name}\``);
  const [[summary]] = await pool.query(`SELECT COUNT(*) AS STUDENTS, ${counts.join(", ")} ${FROM}`, base);
  const [[{ running }]] = await pool.query(`SELECT COUNT(*) AS running ${FROM} AND sub.ai_status IN ('QUEUED','GRADING')`, base);

  return {
    rows: rows.map((r) => ({
      student: { nim: r.std_nim, name: r.std_name, class: r.std_class },
      submission: r.id ? submissionFromRow(r) : null,
    })),
    total,
    page: current,
    pageSize: size,
    summary: Object.fromEntries(Object.entries(summary).map(([k, v]) => [k, Number(v)])),
    gradingRunning: Number(running) > 0,
  };
}
