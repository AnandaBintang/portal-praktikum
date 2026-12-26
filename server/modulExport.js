/** Export nilai Modul satu kelas: satu tabel, ditulis sebagai CSV, XLSX, atau PDF. */
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { filterAssignmentsForStudent } from "./authLogic.js";
import { csvCell, plainCell } from "./csv.js";

/**
 * Satu kolom per tugas yang berlaku bagi kelas, urut week; week ganda dinomori menurut deadline lalu judul.
 * Sel: nilai akhir atau draf (seperti dashboard), 0 bila belum kumpul dan deadline lewat, selain itu null.
 */
export function buildModulTable({ studentClass, prodi, students, assignments, submissions, now = Date.now() }) {
  const due = (a) => Date.parse(a.deadline) || Infinity;
  const modules = filterAssignmentsForStudent(assignments, prodi, studentClass).sort(
    (a, b) => a.week - b.week || (due(a) === due(b) ? 0 : due(a) - due(b)) || a.title.localeCompare(b.title)
  );
  const labels = modules.map((asg) => {
    const sameWeek = modules.filter((m) => m.week === asg.week);
    return sameWeek.length > 1 ? `Modul ${asg.week} (${sameWeek.indexOf(asg) + 1})` : `Modul ${asg.week}`;
  });

  const byKey = new Map(submissions.map((s) => [`${s.assignmentId}|${s.studentNim}`, s]));
  const unvalidated = modules.map(() => 0);
  const rows = students
    .filter((s) => s.class === studentClass)
    .sort((a, b) => a.nim.localeCompare(b.nim))
    .map((student, index) => [
      index + 1,
      student.nim,
      student.name,
      ...modules.map((asg, i) => {
        const sub = byKey.get(`${asg.id}|${student.nim}`);
        if (!sub) return due(asg) < now ? 0 : null;
        if (!sub.isValidated) unvalidated[i] += 1;
        const score = sub.isValidated ? sub.finalScore : (sub.finalScore ?? sub.draftScore ?? sub.rawScore);
        return score ?? null;
      }),
    ]);

  return {
    headers: ["No", "NIM", "Nama", ...labels],
    rows,
    unvalidated: labels.map((modul, i) => ({ modul, count: unvalidated[i] })).filter((u) => u.count > 0),
  };
}

export const toCsv = ({ headers, rows }) =>
  [
    headers.map(plainCell).join(","),
    ...rows.map(([no, nim, name, ...scores]) => [no, plainCell(nim), csvCell(name), ...scores.map(plainCell)].join(",")),
  ].join("\n");

export function toXlsx({ headers, rows }) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Nilai Modul");
  sheet.addRows([headers, ...rows]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column, i) => (column.width = [6, 18, 32][i] ?? 14));
  return book.xlsx.writeBuffer();
}

/** A4 landscape; header tabel diulang di tiap halaman. Font bawaan hanya mencakup karakter Latin. */
export function writePdf(out, { headers, rows }, { title, subtitle }) {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 30 });
  doc.pipe(out);
  const left = doc.page.margins.left;
  const tableWidth = doc.page.width - left * 2;
  const fixed = [28, 80, 170];
  const scoreWidth = (tableWidth - fixed.reduce((a, b) => a + b)) / Math.max(1, headers.length - fixed.length);
  const widths = headers.map((_, i) => fixed[i] ?? scoreWidth);

  doc.font("Helvetica-Bold").fontSize(13).text(title);
  doc.font("Helvetica").fontSize(10).text(subtitle).moveDown();

  let y = doc.y;
  const drawRow = (cells, font) => {
    const texts = cells.map((c) => String(c ?? ""));
    doc.font(font).fontSize(8);
    const height = Math.max(...texts.map((t, i) => doc.heightOfString(t || " ", { width: widths[i] - 6 }))) + 6;
    if (y + height > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      y = doc.page.margins.top;
      if (cells !== headers) drawRow(headers, "Helvetica-Bold");
      doc.font(font);
    }
    let x = left;
    texts.forEach((text, i) => {
      doc.rect(x, y, widths[i], height).stroke();
      doc.text(text, x + 3, y + 3, { width: widths[i] - 6 });
      x += widths[i];
    });
    y += height;
  };
  drawRow(headers, "Helvetica-Bold");
  for (const row of rows) drawRow(row, "Helvetica");
  doc.end();
}
