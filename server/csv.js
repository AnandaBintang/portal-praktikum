/**
 * Sel CSV yang aman untuk spreadsheet: teks berawalan = + - @ tab atau CR diberi awalan ' agar tidak
 * dieksekusi sebagai rumus (CSV injection). Angka ditulis apa adanya.
 * Teks dikutip bila alwaysQuote (bawaan) atau memuat koma, kutip, atau baris baru; identitas pendek
 * (NIM, kelas) boleh tanpa kutip lewat plainCell.
 */
export function csvCell(value, { alwaysQuote = true } = {}) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return alwaysQuote || /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const plainCell = (value) => csvCell(value, { alwaysQuote: false });
