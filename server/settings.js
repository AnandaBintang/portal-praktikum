/**
 * Prodi (nama dan kelas) serta semester aktif, disimpan di database.
 * ponytail: cache per proses, diperbarui saat disimpan lewat proses ini; banyak instance butuh TTL.
 */
import { getPool } from "./db.js";

// ID prodi tetap: route, prompt penilaian, dan template bergantung padanya.
export const PRODI_IDS = ["informatika", "bisnis-digital"];
const CLASS_CODE = /^[A-Za-z0-9._-]{1,32}$/;

let current = { semester: "", prodi: {} };
let loading = null;

export const getSettings = () => current;
export const setSettings = (next) => {
  current = next;
};
export const prodiClasses = (prodi) => current.prodi[prodi]?.classes ?? [];
export const prodiForClass = (studentClass) => {
  const wanted = String(studentClass || "").trim();
  return PRODI_IDS.find((id) => prodiClasses(id).includes(wanted)) ?? null;
};

/** Muat sekali; kegagalan (database belum siap) dicoba lagi pada panggilan berikutnya. */
export function ensureSettings() {
  loading ??= getPool()
    .query("SELECT data FROM app_settings WHERE id = 1")
    .then(([rows]) => {
      if (!rows[0]) throw new Error("Pengaturan belum ada; jalankan pnpm migrate.");
      current = typeof rows[0].data === "string" ? JSON.parse(rows[0].data) : rows[0].data;
    })
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

/** Data yang sudah dirapikan, atau { problem }. */
export function parseSettings(body) {
  const semester = String(body?.semester ?? "").trim();
  if (!semester || semester.length > 64) return { problem: "Semester aktif wajib diisi (maksimal 64 karakter)." };
  const prodi = {};
  const seen = new Set();
  for (const id of PRODI_IDS) {
    const name = String(body?.prodi?.[id]?.name ?? "").trim();
    const list = body?.prodi?.[id]?.classes;
    if (!name || name.length > 100) return { problem: "Nama prodi wajib diisi (maksimal 100 karakter)." };
    if (!Array.isArray(list) || list.length === 0) return { problem: `${name}: minimal satu kelas.` };
    const classes = list.map((c) => String(c).trim());
    for (const code of classes) {
      if (!CLASS_CODE.test(code)) return { problem: `Kode kelas "${code.slice(0, 40)}" tidak valid (huruf, angka, titik, - atau _).` };
      if (seen.has(code)) return { problem: `Kode kelas ${code} dipakai lebih dari sekali.` };
      seen.add(code);
    }
    prodi[id] = { name, classes };
  }
  return { semester, prodi };
}

/** Kelas yang masih dipakai tidak boleh hilang; kembalikan daftarnya, atau simpan dan kembalikan []. */
export async function saveSettings(next) {
  const kept = new Set(PRODI_IDS.flatMap((id) => next.prodi[id].classes));
  const removed = PRODI_IDS.flatMap(prodiClasses).filter((c) => !kept.has(c));
  const orphaned = [];
  for (const code of removed) {
    const json = JSON.stringify(code);
    const [[row]] = await getPool().query(
      `SELECT EXISTS(SELECT 1 FROM students WHERE class = ?)
           OR EXISTS(SELECT 1 FROM assignments WHERE JSON_CONTAINS(target_classes, ?))
           OR EXISTS(SELECT 1 FROM onsite_assessments WHERE JSON_CONTAINS(target_classes, ?))
           OR EXISTS(SELECT 1 FROM users WHERE JSON_CONTAINS(assigned_classes, ?)) AS used`,
      [code, json, json, json]
    );
    if (Number(row.used)) orphaned.push(code);
  }
  if (orphaned.length) return orphaned;
  await getPool().execute("UPDATE app_settings SET data = ? WHERE id = 1", [JSON.stringify(next)]);
  current = next;
  return [];
}
