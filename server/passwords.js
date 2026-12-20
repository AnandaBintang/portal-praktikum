/**
 * Hash password dengan scrypt (stdlib, memory-hard; 32 MiB per hash).
 * Format tersimpan: scrypt$N$r$p$salt(base64)$hash(base64).
 * ponytail: ganti argon2id bila dependensi native boleh ditambah.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export const isHashed = (stored) => typeof stored === "string" && stored.startsWith("scrypt$");

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEMORY });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

/** false untuk password salah, hash rusak, maupun nilai lama yang masih plaintext. */
export async function verifyPassword(password, stored) {
  if (!isHashed(stored) || typeof password !== "string") return false;
  const [, n, r, p, salt, hash] = stored.split("$");
  const expected = Buffer.from(hash || "", "base64");
  if (expected.length === 0) return false;
  const actual = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEMORY,
  });
  return timingSafeEqual(actual, expected);
}

/** Mengembalikan pesan galat, atau null bila password baru diterima. */
export function validateNewPassword(newPassword, currentPassword) {
  if (typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD_LENGTH) {
    return `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return `Password baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`;
  }
  if (newPassword === currentPassword) {
    return "Password baru harus berbeda dari password saat ini.";
  }
  return null;
}
