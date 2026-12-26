/**
 * Kemiripan antar laporan satu tugas: Jaccard atas sidik 5 kata. Teks soal dan frasa yang dipakai
 * mayoritas laporan (template) tidak dihitung. Hasilnya sinyal untuk ditinjau, bukan bukti.
 */
import path from "node:path";
import { getPool } from "./db.js";
import { extractTextFromPdf } from "./pdfExtractor.js";
import { storedFileName } from "./uploads.js";

const SHINGLE = 5;
const MIN_SHINGLES = 20;
export const SIMILARITY_THRESHOLD = 0.5;

/** FNV-1a 32-bit atas tiap SHINGLE kata berurutan. */
export function fingerprint(text) {
  const words = String(text || "").toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  const hashes = new Set();
  for (let i = 0; i + SHINGLE <= words.length; i++) {
    let h = 0x811c9dc5;
    for (const c of words.slice(i, i + SHINGLE).join(" ")) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
    hashes.add(h >>> 0);
  }
  return hashes;
}

/** docs: [{ key, hashes }]. Mengembalikan pasangan { a, b, score } di atas ambang. */
export async function similarPairs(docs, ignored = new Set()) {
  const df = new Map();
  for (const d of docs) for (const h of d.hashes) df.set(h, (df.get(h) || 0) + 1);
  // Penyaringan mayoritas hanya bermakna bila laporan cukup banyak.
  const common = docs.length >= 8 ? docs.length / 2 : Infinity;
  const sets = docs.map((d) => ({ key: d.key, set: new Set([...d.hashes].filter((h) => !ignored.has(h) && df.get(h) <= common)) }));
  const pairs = [];
  for (let i = 0; i < sets.length; i++) {
    await new Promise(setImmediate); // O(n²): beri giliran pada request lain
    for (let j = i + 1; j < sets.length; j++) {
      const [small, large] = sets[i].set.size <= sets[j].set.size ? [sets[i].set, sets[j].set] : [sets[j].set, sets[i].set];
      if (small.size < MIN_SHINGLES) continue;
      let shared = 0;
      for (const h of small) if (large.has(h)) shared += 1;
      const score = shared / (small.size + large.size - shared);
      if (score >= SIMILARITY_THRESHOLD) pairs.push({ a: sets[i].key, b: sets[j].key, score });
    }
  }
  return pairs;
}

export async function saveFingerprint(filePath, assignmentId, text) {
  const hashes = Uint32Array.from(fingerprint(text));
  await getPool().execute(
    `INSERT INTO report_fingerprints (file_path, assignment_id, hashes, compared) VALUES (?, ?, ?, 0)
     ON DUPLICATE KEY UPDATE hashes = VALUES(hashes), compared = 0`,
    [filePath, assignmentId, Buffer.from(hashes.buffer)]
  );
}

/** Sidik untuk laporan PDF yang sudah ada sebelum fitur ini (atau yang sidiknya gagal tersimpan). */
export async function backfillFingerprints(submissionsDir) {
  const [rows] = await getPool().query(
    `SELECT DISTINCT s.file_path, s.assignment_id FROM submissions s
     LEFT JOIN report_fingerprints f ON f.file_path = s.file_path
     WHERE f.file_path IS NULL AND s.file_name LIKE \x27%.pdf\x27`
  );
  for (const row of rows) {
    const name = storedFileName(row.file_path);
    // Tak terbaca: simpan sidik kosong agar tidak dicoba terus.
    const text = name ? await extractTextFromPdf(path.join(submissionsDir, name)).catch(() => null) : "";
    if (text !== null) await saveFingerprint(row.file_path, row.assignment_id, text);
  }
}

/** Hitung ulang pasangan untuk tugas yang punya sidik baru. */
export async function refreshSimilarity() {
  const pool = getPool();
  const [dirty] = await pool.query("SELECT DISTINCT assignment_id AS id FROM report_fingerprints WHERE compared = 0");
  for (const { id } of dirty) {
    // Berkas yang sudah diganti tidak ikut dibandingkan.
    await pool.query(
      "DELETE FROM report_fingerprints WHERE assignment_id = ? AND file_path NOT IN (SELECT file_path FROM submissions WHERE assignment_id = ?)",
      [id, id]
    );
    const [rows] = await pool.query("SELECT file_path, hashes FROM report_fingerprints WHERE assignment_id = ?", [id]);
    const [[asg]] = await pool.query("SELECT description FROM assignments WHERE id = ?", [id]);
    const docs = rows.map((r) => ({
      key: r.file_path,
      hashes: new Set(new Uint32Array(r.hashes.buffer.slice(r.hashes.byteOffset, r.hashes.byteOffset + r.hashes.length))),
    }));
    const pairs = await similarPairs(docs, fingerprint(asg?.description));
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("DELETE FROM report_similarity WHERE assignment_id = ?", [id]);
      if (pairs.length) {
        await conn.query("INSERT INTO report_similarity (assignment_id, file_a, file_b, score) VALUES ?", [
          pairs.map((p) => [id, p.a, p.b, p.score.toFixed(3)]),
        ]);
      }
      await conn.query("UPDATE report_fingerprints SET compared = 1 WHERE file_path IN (?)", [docs.map((d) => d.key).concat("")]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }
}

/** Pasangan mirip satu tugas beserta pemilik tiap berkas (berkas kelompok punya beberapa). */
export async function listSimilarity(assignmentId) {
  const pool = getPool();
  const [pairs] = await pool.query("SELECT file_a, file_b, score FROM report_similarity WHERE assignment_id = ? ORDER BY score DESC", [assignmentId]);
  const [subs] = await pool.query(
    "SELECT id, student_nim AS nim, student_name AS name, student_class AS studentClass, file_path FROM submissions WHERE assignment_id = ?",
    [assignmentId]
  );
  const owners = Map.groupBy(subs, (s) => s.file_path);
  return pairs
    .filter((p) => owners.has(p.file_a) && owners.has(p.file_b))
    .map((p) => ({
      score: Number(p.score),
      sides: [p.file_a, p.file_b].map((file) => owners.get(file).map(({ file_path, ...owner }) => owner)),
    }));
}
