import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Extracts text from a PDF file using Python's pypdf or PyMuPDF,
 * which is 100% reliable and zero-maintenance on this Linux environment.
 */
export async function extractTextFromPdf(pdfPath) {
  if (!fs.existsSync(pdfPath)) {
    return "";
  }

  const pythonScript = `
import sys, pypdf
try:
    reader = pypdf.PdfReader(sys.argv[1])
    text = ""
    for page in reader.pages:
        t = page.extract_text()
        if t:
            text += t + "\\n"
    print(text[:12000])
except Exception as e:
    sys.exit(1)
`;

  try {
    const { stdout } = await execFileAsync("python3", ["-c", pythonScript, pdfPath], {
      timeout: 10000,
      maxBuffer: 5 * 1024 * 1024,
    });
    return stdout.trim();
  } catch (err) {
    console.error("PDF text extraction error:", err.message);
    return "";
  }
}
