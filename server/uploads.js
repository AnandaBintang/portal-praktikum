/**
 * Unggahan: nama berkas acak, daftar tipe yang diizinkan, dan verifikasi isi lewat signature.
 * Berkas hanya disajikan lewat route berotorisasi; tidak ada mount statis.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const startsWith = (buf, bytes) => bytes.every((b, i) => buf[i] === b);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

// Signature awal berkas per ekstensi; WebP memeriksa "RIFF....WEBP" secara terpisah.
const SIGNATURES = {
  ".pdf": [ascii("%PDF-")],
  ".zip": [ascii("PK\x03\x04"), ascii("PK\x05\x06")],
  ".png": [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ".jpg": [[0xff, 0xd8, 0xff]],
  ".jpeg": [[0xff, 0xd8, 0xff]],
  ".gif": [ascii("GIF87a"), ascii("GIF89a")],
  ".webp": [],
};

export const MIME_BY_EXT = {
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export const SUBMISSION_EXTS = new Set([".pdf", ".zip"]);
export const QUESTION_EXTS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp"]);

export const extOf = (fileName) => path.extname(String(fileName || "")).toLowerCase();

/** Nama berkas di disk: awalan + 128 bit acak + ekstensi yang sudah lolos daftar. */
export const randomUploadName = (prefix, originalName) =>
  `${prefix}_${randomBytes(16).toString("hex")}${extOf(originalName)}`;

/** Berkas di disk benar-benar berisi tipe yang diklaim ekstensinya. */
export async function hasExpectedSignature(filePath, ext) {
  const signatures = SIGNATURES[ext];
  if (!signatures) return false;
  const handle = await fs.open(filePath, "r");
  try {
    const buf = Buffer.alloc(12);
    const { bytesRead } = await handle.read(buf, 0, 12, 0);
    const head = buf.subarray(0, bytesRead);
    if (ext === ".webp") return head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP";
    return signatures.some((sig) => head.length >= sig.length && startsWith(head, sig));
  } finally {
    await handle.close();
  }
}

/** Nama berkas tersimpan (path.basename) untuk path di database, atau null bila bukan berkas di folder itu. */
export function storedFileName(storedPath) {
  const name = path.basename(String(storedPath || ""));
  return name && name !== "." && name !== ".." ? name : null;
}
