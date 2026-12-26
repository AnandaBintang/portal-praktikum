/**
 * PIN mahasiswa: identitas untuk mengumpulkan laporan, membuka halaman Cek, dan mengganti PIN.
 * PIN disimpan sebagai hash scrypt (kolom students.pin_hash) dan hanya ditampilkan sekali ke pengelola.
 *
 * Throttle tiga lapis: 5 percobaan per (NIM + IP) dan 100 per IP (lebih longgar dari login
 * pengelola karena satu lab kampus bisa berbagi satu IP), plus 20 per NIM lintas IP. Penyerang
 * satu IP tidak bisa mengunci mahasiswa dari IP lain; PIN 6 digit dengan 20 tebakan per 15 menit
 * per NIM tetap butuh lebih dari setahun untuk ditebak.
 * ponytail: dihitung di memori satu proses. Pindah ke tabel bila multi-instance.
 */
import { randomBytes, randomInt } from "node:crypto";
import { getPool } from "./db.js";
import { createLoginThrottle } from "./loginThrottle.js";
import { hashPassword, verifyPassword } from "./passwords.js";

export const PIN_MIN_LENGTH = 6;
export const PIN_MAX_LENGTH = 64;
const WRONG = "NIM atau PIN salah. Jika belum menerima PIN, hubungi asisten praktikum.";
// \d di JS hanya cocok digit ASCII; kolasi MySQL menyamakan NIM fullwidth dengan ASCII, jadi
// bentuk lain ditolak sebelum throttle agar satu NIM tidak punya banyak kunci throttle.
export const NIM_FORMAT = /^\d{6,20}$/;

const throttlePerNimIp = createLoginThrottle({ maxPerAccount: 5, maxPerIp: 100 });
const throttlePerNim = createLoginThrottle({ maxPerAccount: 20, maxPerIp: Infinity });
// Hash tiruan agar NIM tak dikenal atau belum ber-PIN memakan waktu sama dengan PIN salah.
const dummyHash = hashPassword(randomBytes(16).toString("hex"));

/** PIN acak 6 digit. */
export const generatePin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Mengembalikan pesan galat, atau null bila PIN baru diterima. */
export function validateNewPin(newPin, currentPin) {
  if (typeof newPin !== "string" || newPin.length < PIN_MIN_LENGTH) {
    return `PIN baru minimal ${PIN_MIN_LENGTH} karakter.`;
  }
  if (newPin.length > PIN_MAX_LENGTH) return `PIN baru maksimal ${PIN_MAX_LENGTH} karakter.`;
  if (newPin === currentPin) return "PIN baru harus berbeda dari PIN saat ini.";
  return null;
}

export async function setStudentPin(nim, pin) {
  const [result] = await getPool().execute("UPDATE students SET pin_hash = ? WHERE nim = ?", [
    await hashPassword(pin),
    nim,
  ]);
  return result.affectedRows > 0;
}

/** Seperti setStudentPin, tetapi hanya bila belum ada PIN; false bila PIN sudah diisi pihak lain. */
export async function setStudentPinIfUnset(nim, pin) {
  const [result] = await getPool().execute("UPDATE students SET pin_hash = ? WHERE nim = ? AND pin_hash IS NULL", [
    await hashPassword(pin),
    nim,
  ]);
  return result.affectedRows > 0;
}

/** Set NIM yang sudah punya PIN, untuk menandai daftar mahasiswa pengelola. */
export async function nimsWithPin() {
  const [rows] = await getPool().query("SELECT nim FROM students WHERE pin_hash IS NOT NULL");
  return new Set(rows.map((r) => r.nim));
}

/** Mahasiswa yang belum punya PIN: [{ nim, name, class }]. */
export async function studentsWithoutPin() {
  const [rows] = await getPool().query(
    "SELECT nim, name, class FROM students WHERE pin_hash IS NULL ORDER BY class, name"
  );
  return rows;
}

export async function findStudent(nim) {
  const [rows] = await getPool().query("SELECT nim, name, class FROM students WHERE nim = ?", [nim]);
  return rows[0] || null;
}

/**
 * Membuktikan identitas. Mahasiswa ber-PIN wajib NIM + PIN; yang belum punya PIN cukup NIM,
 * kecuali `requirePin` (mengubah data akun, agar orang lain tidak bisa mengambil alih).
 * Mengembalikan { nim, name, class } bila lolos; bila tidak, langsung menjawab 401/429 dan
 * mengembalikan null. Percobaan dicatat sebelum verifikasi (tebakan paralel tidak lolos) dan
 * dihapus bila berhasil.
 */
export async function authenticateStudent(req, res, nim, pin, { requirePin = false } = {}) {
  const cleanNim = String(nim ?? "").trim();
  if (!NIM_FORMAT.test(cleanNim)) {
    res.status(401).json({ success: false, message: WRONG });
    return null;
  }
  // Per (NIM + IP) dulu: IP yang sudah diblokir tidak lagi menghabiskan jatah NIM lintas IP.
  const wait = throttlePerNimIp.attempt(`${cleanNim}|${req.ip}`, req.ip) || throttlePerNim.attempt(cleanNim, req.ip);
  if (wait > 0) {
    res.setHeader("Retry-After", String(wait));
    res.status(429).json({
      success: false,
      message: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.",
    });
    return null;
  }

  const [rows] = await getPool().query("SELECT nim, name, class, pin_hash FROM students WHERE nim = ?", [cleanNim]);
  const row = rows[0];
  const matches = await verifyPassword(typeof pin === "string" ? pin : "", row?.pin_hash || (await dummyHash));
  const valid = row?.pin_hash ? matches : Boolean(row) && !requirePin;
  if (!valid) {
    res.status(401).json({ success: false, message: WRONG });
    return null;
  }
  throttlePerNimIp.success(`${cleanNim}|${req.ip}`, req.ip);
  throttlePerNim.success(cleanNim, req.ip);
  return { nim: row.nim, name: row.name, class: row.class };
}
