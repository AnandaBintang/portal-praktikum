/** Perintah balasan yang sama untuk email dan Telegram. */
import { validateSubmission } from "./validation.js";

export const REPLY_HELP = "Balas dengan salah satu:\nSETUJU / ACC (pilih satu)\nNILAI: 85\nBaris berikutnya (opsional) menjadi catatan untuk mahasiswa.";

/**
 * Baris pertama SETUJU/ACC atau NILAI: <0-100>; baris berikutnya catatan. null bila tidak dikenali.
 * score undefined berarti memakai Draf Nilai apa adanya.
 */
export function parseReply(text) {
  const [first, ...rest] = String(text ?? "").trim().split(/\r?\n/);
  const note = rest.join("\n").trim() || undefined;
  const command = first.trim();
  if (/^(setuju|acc)\s*[.!]?$/i.test(command)) return { note };
  const match = /^nilai\s*:\s*(\d{1,3}(?:[.,]\d)?)$/i.exec(command);
  const score = match && Number(match[1].replace(",", "."));
  return match && score <= 100 ? { score, note } : null;
}

/** Jalankan perintah atas permintaan yang sudah diperiksa pemiliknya; mengembalikan { ok, message }. */
export async function answerRequest({ request, staff, submission }, { score, note }, channel) {
  const result = await validateSubmission({
    submissionId: submission.id,
    user: staff,
    channel,
    version: request.version,
    score,
    feedback: note,
  });
  return {
    ok: result.ok,
    message: result.ok ? `Tersimpan. Nilai ${submission.studentName}: ${result.submission.finalScore}.` : result.message,
  };
}
