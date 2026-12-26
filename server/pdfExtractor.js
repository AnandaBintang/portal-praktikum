import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Ekstraksi teks PDF bergantung pada Python + pypdf (requirements.txt). PDF_PYTHON memilih interpreternya.
const python = () => process.env.PDF_PYTHON || "python3";

const SCRIPT = `
import sys, pypdf
reader = pypdf.PdfReader(sys.argv[1])
print("\\n".join(page.extract_text() or "" for page in reader.pages)[:12000])
`;

/** Teks PDF (bisa kosong, mis. hasil scan). Melempar bila berkas tak terbaca atau dependensi tak ada. */
export async function extractTextFromPdf(pdfPath) {
  const { stdout } = await execFileAsync(python(), ["-c", SCRIPT, pdfPath], {
    timeout: 10000,
    maxBuffer: 5 * 1024 * 1024,
  });
  return stdout.trim();
}

/** Peringatan saat start bila laporan tidak akan bisa dinilai otomatis. */
export async function warnIfPdfExtractionUnavailable() {
  try {
    await execFileAsync(python(), ["-c", "import pypdf"], { timeout: 10000 });
  } catch {
    console.warn(
      `PERINGATAN: ekstraksi PDF tidak tersedia (${python()} + pypdf). Pasang dengan "pip install -r requirements.txt"; sampai itu laporan ditandai untuk penilaian manual.`
    );
  }
}
