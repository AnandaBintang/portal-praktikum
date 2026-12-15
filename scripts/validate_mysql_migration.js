/**
 * Validasi JSON vs MySQL pasca migrasi. Keluar 0 jika identik, 1 jika ada beda.
 * Jalankan: node scripts/validate_mysql_migration.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "../server/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");

try {
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
} catch { /* abaikan */ }

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
const ndt = (v) => {
  if (!v) return null;
  // MySQL DATETIME (dateStrings) "YYYY-MM-DD HH:MM:SS" dibaca apa adanya sebagai UTC literal.
  // Bandingkan sampai detik saja (abaikan milidetik) karena DATETIME tidak simpan ms.
  const s = String(v).slice(0, 19).replace(" ", "T") + "Z";
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : Math.floor(d.getTime() / 1000);
};
const nnum = (v) => (v === null || v === undefined ? null : Number(v));
// Stringify stabil untuk bandingkan isi object tanpa peduli urutan key
const stable = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
};

let failures = 0;
const fail = (msg) => { failures++; console.log("MISMATCH:", msg); };

async function run() {
  const pool = getPool();

  // 1. Count check
  const counts = {
    students: ["students", "SELECT COUNT(*) c FROM students"],
    assignments: ["assignments", "SELECT COUNT(*) c FROM assignments"],
    users: ["users", "SELECT COUNT(*) c FROM users"],
    submissions: ["submissions", "SELECT COUNT(*) c FROM submissions"],
    "quiz-bonus": ["quiz_bonus", "SELECT COUNT(*) c FROM quiz_bonus"],
  };
  for (const [file, sql] of Object.values(counts)) {
    const j = readJson(file === "quiz_bonus" ? "quiz-bonus.json" : `${file}.json`);
    const [rows] = await pool.query(sql);
    if (j.length !== rows[0].c) fail(`${file}: json=${j.length} mysql=${rows[0].c}`);
    else console.log(`OK count ${file}: ${j.length}`);
  }

  // 2. Students full compare
  {
    const js = readJson("students.json");
    const [rows] = await pool.query("SELECT nim, name, class FROM students");
    const m = new Map(rows.map((r) => [r.nim, r]));
    for (const s of js) {
      const r = m.get(s.nim);
      if (!r) { fail(`student hilang ${s.nim}`); continue; }
      if (r.name !== s.name) fail(`student name ${s.nim}`);
      if (r.class !== s.class) fail(`student class ${s.nim}`);
    }
    console.log(`OK students detail: ${js.length}`);
  }

  // 3. Assignments full compare
  {
    const js = readJson("assignments.json");
    const [rows] = await pool.query("SELECT * FROM assignments");
    const m = new Map(rows.map((r) => [r.id, r]));
    for (const a of js) {
      const r = m.get(a.id);
      if (!r) { fail(`assignment hilang ${a.id}`); continue; }
      if (r.title !== a.title) fail(`assignment title ${a.id}`);
      if (Number(r.week) !== Number(a.week)) fail(`assignment week ${a.id}`);
      if (r.course !== a.course) fail(`assignment course ${a.id}`);
      if (r.prodi !== (a.prodi || "informatika")) fail(`assignment prodi ${a.id}`);
      const tcDb = r.target_classes ? stable(typeof r.target_classes === "string" ? JSON.parse(r.target_classes) : r.target_classes) : null;
      const tcJs = a.targetClasses ? stable(a.targetClasses) : null;
      if (tcDb !== tcJs) fail(`assignment targetClasses ${a.id}: ${tcDb} vs ${tcJs}`);
      if (r.description !== (a.description || "")) fail(`assignment description ${a.id}`);
      if (ndt(r.deadline) !== ndt(a.deadline)) fail(`assignment deadline ${a.id}`);
      if (r.attachment_url !== (a.attachmentUrl || "")) fail(`assignment attachment ${a.id}`);
      if (Number(r.is_group_task) !== (a.isGroupTask ? 1 : 0)) fail(`assignment isGroupTask ${a.id}`);
    }
    console.log(`OK assignments detail: ${js.length}`);
  }

  // 4. Submissions full compare (semua field penting)
  {
    const js = readJson("submissions.json");
    const [rows] = await pool.query("SELECT * FROM submissions");
    const m = new Map(rows.map((r) => [r.id, r]));
    let checked = 0;
    for (const s of js) {
      const r = m.get(s.id);
      if (!r) { fail(`submission hilang ${s.id}`); continue; }
      const eq = (db, jv, name) => {
        const a = db === null || db === undefined ? null : db;
        const b = jv === null || jv === undefined || jv === "" ? (a === "" ? "" : null) : jv;
        if (String(a ?? "") !== String(b ?? "") && !(a === null && b === null)) {
          if (typeof a === "number" || typeof b === "number") {
            if (Number(a) !== Number(b)) fail(`sub ${s.id} ${name}: ${a} vs ${b}`);
          } else fail(`sub ${s.id} ${name}: ${String(a).slice(0, 40)} vs ${String(b).slice(0, 40)}`);
        }
      };
      eq(r.assignment_id, s.assignmentId, "assignmentId");
      eq(r.student_nim, s.studentNim, "studentNim");
      eq(r.student_name, s.studentName, "studentName");
      eq(r.student_class, s.studentClass, "studentClass");
      eq(r.prodi, s.prodi || "informatika", "prodi");
      if (ndt(r.submitted_at) !== ndt(s.submittedAt)) fail(`sub ${s.id} submittedAt`);
      eq(r.file_name, s.fileName || "", "fileName");
      eq(r.file_path, s.filePath || "", "filePath");
      eq(r.file_size, s.fileSize || "", "fileSize");
      if (Number(r.is_late) !== (s.isLate ? 1 : 0)) fail(`sub ${s.id} isLate`);
      if (Number(r.days_late) !== Number(s.daysLate || 0)) fail(`sub ${s.id} daysLate`);
      if (Number(r.penalty_points) !== Number(s.penaltyPoints || 0)) fail(`sub ${s.id} penalty`);
      if (nnum(r.raw_score) !== nnum(s.rawScore)) fail(`sub ${s.id} rawScore`);
      if (nnum(r.draft_score) !== nnum(s.draftScore)) fail(`sub ${s.id} draftScore`);
      if (nnum(r.final_score) !== nnum(s.finalScore)) fail(`sub ${s.id} finalScore`);
      const rsDb = r.rubric_scores ? stable(typeof r.rubric_scores === "string" ? JSON.parse(r.rubric_scores) : r.rubric_scores) : null;
      const rsJs = s.rubricScores ? stable(s.rubricScores) : null;
      if (rsDb !== rsJs) fail(`sub ${s.id} rubricScores`);
      if ((r.feedback ?? null) !== (s.feedback ?? null)) fail(`sub ${s.id} feedback`);
      if (Number(r.is_ai_indicated) !== (s.isAiIndicated ? 1 : 0)) fail(`sub ${s.id} isAiIndicated`);
      if ((r.ai_indicated_reason ?? null) !== (s.aiIndicatedReason ?? null)) fail(`sub ${s.id} aiReason`);
      eq(r.status, s.status, "status");
      if (ndt(r.graded_at) !== ndt(s.gradedAt)) fail(`sub ${s.id} gradedAt`);
      eq(r.graded_by, s.gradedBy || "", "gradedBy");
      if ((r.extracted_snippet ?? null) !== (s.extractedSnippet ?? null)) fail(`sub ${s.id} snippet`);
      if (Number(r.is_validated) !== (s.isValidated ? 1 : 0)) fail(`sub ${s.id} isValidated`);
      if (Number(r.is_resubmission) !== (s.isResubmission ? 1 : 0)) fail(`sub ${s.id} isResubmission`);
      if (ndt(r.resubmitted_at) !== ndt(s.resubmittedAt)) fail(`sub ${s.id} resubmittedAt`);
      if (ndt(r.previous_submitted_at) !== ndt(s.previousSubmittedAt)) fail(`sub ${s.id} prevSubmittedAt`);
      eq(r.previous_file_name, s.previousFileName || "", "prevFileName");
      if (Number(r.resubmission_count) !== Number(s.resubmissionCount || 0)) fail(`sub ${s.id} resubCount`);
      if (nnum(r.quiz_rank) !== nnum(s.quizRank)) fail(`sub ${s.id} quizRank`);
      if (nnum(r.quiz_bonus) !== nnum(s.quizBonus)) fail(`sub ${s.id} quizBonus`);
      eq(r.quiz_bonus_by, s.quizBonusBy || null, "quizBonusBy");
      if (ndt(r.quiz_bonus_at) !== ndt(s.quizBonusAt)) fail(`sub ${s.id} quizBonusAt`);
      if (nnum(r.quiz_base_score) !== nnum(s.quizBaseScore)) fail(`sub ${s.id} quizBaseScore`);
      if (nnum(r.quiz_previous_final_score) !== nnum(s.quizPreviousFinalScore)) fail(`sub ${s.id} quizPreviousFinalScore`);
      const qpivDb = r.quiz_previous_is_validated === null || r.quiz_previous_is_validated === undefined ? null : Number(r.quiz_previous_is_validated);
      const qpivJs = s.quizPreviousIsValidated === undefined ? null : (s.quizPreviousIsValidated ? 1 : 0);
      if (qpivDb !== qpivJs) fail(`sub ${s.id} quizPreviousIsValidated`);
      eq(r.quiz_previous_status, s.quizPreviousStatus || null, "quizPreviousStatus");
      if (ndt(r.quiz_previous_graded_at) !== ndt(s.quizPreviousGradedAt)) fail(`sub ${s.id} quizPreviousGradedAt`);
      eq(r.quiz_previous_graded_by, s.quizPreviousGradedBy || null, "quizPreviousGradedBy");
      if ((r.quiz_previous_feedback ?? null) !== (s.quizPreviousFeedback ?? null)) fail(`sub ${s.id} quizPreviousFeedback`);
      eq(r.late_override_by, s.lateOverrideBy || null, "lateOverrideBy");
      if (ndt(r.late_override_at) !== ndt(s.lateOverrideAt)) fail(`sub ${s.id} lateOverrideAt`);
      eq(r.late_override_note, s.lateOverrideNote || null, "lateOverrideNote");
      if (ndt(r.regraded_at) !== ndt(s.regradedAt)) fail(`sub ${s.id} regradedAt`);
      eq(r.regrade_model, s.regradeModel || null, "regradeModel");
      eq(r.regrade_rubric, s.regradeRubric || null, "regradeRubric");
      eq(r.group_id, s.groupId || null, "groupId");
      const gmDb = r.group_members ? stable(typeof r.group_members === "string" ? JSON.parse(r.group_members) : r.group_members) : null;
      const gmJs = s.groupMembers ? stable(s.groupMembers) : null;
      if (gmDb !== gmJs) fail(`sub ${s.id} groupMembers`);
      if (Number(r.is_group_leader) !== (s.isGroupLeader ? 1 : 0)) fail(`sub ${s.id} isGroupLeader`);
      checked++;
    }
    // orphan check: submission di mysql tapi tidak di json
    const jIds = new Set(js.map((s) => s.id));
    for (const r of rows) {
      if (!jIds.has(r.id)) fail(`orphan di mysql: ${r.id}`);
    }
    console.log(`OK submissions detail: ${checked}`);
  }

  // 5. Users (tanpa print password)
  {
    const js = readJson("users.json");
    const [rows] = await pool.query("SELECT * FROM users");
    const m = new Map(rows.map((r) => [r.username, r]));
    for (const u of js) {
      const r = m.get(u.username);
      if (!r) { fail(`user hilang ${u.username}`); continue; }
      if (r.password !== u.password) fail(`user password ${u.username}`);
      if (r.role !== u.role) fail(`user role ${u.username}`);
      const pDb = r.prodi ? stable(typeof r.prodi === "string" ? JSON.parse(r.prodi) : r.prodi) : null;
      const pJs = u.prodi ? stable(u.prodi) : null;
      if (pDb !== pJs) fail(`user prodi ${u.username}`);
      const aDb = r.assigned_classes ? stable(typeof r.assigned_classes === "string" ? JSON.parse(r.assigned_classes) : r.assigned_classes) : null;
      const aJs = u.assignedClasses ? stable(u.assignedClasses) : null;
      if (aDb !== aJs) fail(`user classes ${u.username}`);
    }
    console.log(`OK users detail: ${js.length}`);
  }

  // 6. FK orphan check
  {
    const [o1] = await pool.query(
      "SELECT COUNT(*) c FROM submissions s LEFT JOIN assignments a ON a.id = s.assignment_id WHERE a.id IS NULL"
    );
    const [o2] = await pool.query(
      "SELECT COUNT(*) c FROM submissions s LEFT JOIN students st ON st.nim = s.student_nim WHERE st.nim IS NULL"
    );
    if (o1[0].c > 0) fail(`orphan submission->assignment: ${o1[0].c}`);
    if (o2[0].c > 0) fail(`orphan submission->student: ${o2[0].c}`);
    console.log("OK fk orphan check");
  }

  await pool.end();
  if (failures > 0) {
    console.log(`VALIDATION FAILED: ${failures} mismatch`);
    process.exit(1);
  }
  console.log("VALIDATION PASSED: json == mysql");
}

run().catch((e) => { console.error("VALIDATOR ERROR:", e.message); process.exit(1); });
