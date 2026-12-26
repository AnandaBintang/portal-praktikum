/** Log audit perubahan nilai: hanya ditambah (di dalam transaksi perubahan) dan dibaca. */
import { isDeepStrictEqual } from "node:util";
import { getPool } from "./db.js";

export const SYSTEM = { actor: { username: "sistem", name: "Sistem" }, action: "system" };

export async function writeAudit(conn, { actor, action, channel = null }, { targetType, targetId, nim, before, after }) {
  await conn.execute(
    `INSERT INTO grade_audit_log (created_at, actor, actor_name, action, channel, target_type, target_id, student_nim, old_value, new_value)
     VALUES (UTC_TIMESTAMP(3), ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [actor.username, actor.name || "", action, channel, targetType, targetId, nim, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]
  );
}

const gradeState = (s) =>
  s && {
    finalScore: s.finalScore ?? null,
    isValidated: Boolean(s.isValidated),
    isLate: Boolean(s.isLate),
    daysLate: Number(s.daysLate || 0),
    penaltyPoints: Number(s.penaltyPoints || 0),
    unlocked: Boolean(s.resubmitUnlockedAt),
  };
const UNGRADED = gradeState({});

/** Catat submission yang keadaan nilainya berubah (termasuk yang dihapus); draf AI saja tidak dicatat. */
export async function auditSubmissions(conn, audit, before, after) {
  const prior = new Map(before.map((s) => [s.id, s]));
  const next = new Map(after.map((s) => [s.id, s]));
  for (const id of new Set([...prior.keys(), ...next.keys()])) {
    const oldState = gradeState(prior.get(id));
    const newState = gradeState(next.get(id));
    const unchanged = isDeepStrictEqual(oldState ?? UNGRADED, newState ?? UNGRADED);
    if (unchanged) continue;
    await writeAudit(conn, audit, {
      targetType: "submission",
      targetId: id,
      nim: (next.get(id) || prior.get(id)).studentNim,
      before: oldState,
      after: newState,
    });
  }
}

const PAGE_SIZE = 50;

export async function listAudit({ submissionId, targetId = submissionId, nim, page }) {
  const where = [];
  const params = [];
  if (targetId) (where.push("target_id = ?"), params.push(String(targetId)));
  if (nim) (where.push("student_nim = ?"), params.push(String(nim)));
  const offset = (Math.max(1, Number.parseInt(page, 10) || 1) - 1) * PAGE_SIZE;
  const [rows] = await getPool().query(
    `SELECT * FROM grade_audit_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, PAGE_SIZE + 1, offset]
  );
  const value = (v) => (typeof v === "string" ? JSON.parse(v) : v);
  return {
    hasMore: rows.length > PAGE_SIZE,
    entries: rows.slice(0, PAGE_SIZE).map((r) => ({
      id: Number(r.id),
      at: r.created_at,
      actor: r.actor,
      actorName: r.actor_name,
      action: r.action,
      channel: r.channel,
      targetType: r.target_type,
      targetId: r.target_id,
      studentNim: r.student_nim,
      before: value(r.old_value),
      after: value(r.new_value),
    })),
  };
}
