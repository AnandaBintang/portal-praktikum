/** Ambil hanya teks yang ditulis pembalas: tanpa kutipan pesan sebelumnya dan tanda tangan. */
const CUT_AT = [
  /^\s*>/,
  /Balas di atas garis ini/i,
  /^\s*-{2,}\s*(Original Message|Pesan Asli|Forwarded message|Pesan yang diteruskan)\s*-{2,}/i,
  /^_{10,}\s*$/,
  /^(From|Dari):\s.*@/i, // blok header Outlook
  /^-- ?$/, // pemisah tanda tangan
  /^(Sent from my |Sent from Outlook|Get Outlook for |Dikirim dari |Terkirim dari )/i,
];

/**
 * "On <tanggal>, X <x@y> wrote:" atau "Pada <tanggal> ... menulis:", bisa terlipat sampai tiga baris.
 * Tahun di baris pertama membedakannya dari catatan yang kebetulan diawali "Pada".
 */
function isAttribution(lines, i) {
  if (!/^\s*(On|Pada)\s.*\b20\d\d\b/.test(lines[i])) return false;
  for (const line of lines.slice(i, i + 3)) {
    if (!line.trim()) return false;
    if (/(wrote|menulis)\s*:\s*$/.test(line)) return true;
  }
  return false;
}

export function stripReply(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const end = lines.findIndex((line, i) => CUT_AT.some((pattern) => pattern.test(line)) || isAttribution(lines, i));
  return (end === -1 ? lines : lines.slice(0, end)).join("\n").trim();
}
