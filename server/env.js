/**
 * Pemuat .env tunggal. Di-import paling awal oleh server agar semua modul
 * membaca konfigurasi yang sama. Variabel yang sudah ada di process.env
 * (shell, test) tidak ditimpa.
 * ponytail: ganti dotenv bila butuh expansion atau nilai multiline.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");

if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
}
