// Aksesibilitas (axe-core) dan layout sempit pada halaman utama.
// Pakai: BASE_URL=... CHROME_PATH=... A11Y_USER=... A11Y_PASSWORD=... node scripts/test_a11y.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import puppeteer from "puppeteer-core";

const { BASE_URL = "http://127.0.0.1:3000", CHROME_PATH, A11Y_USER, A11Y_PASSWORD } = process.env;
if (!CHROME_PATH) throw new Error("Setel CHROME_PATH ke biner Chrome/Chromium.");
const axe = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const pages = ["/", "/informatika", "/cek", "/onsite"];
if (A11Y_USER) pages.push("/informatika?view=dashboard", "/informatika?view=dashboard&tab=onsite");

const browser = await puppeteer.launch({ executablePath: CHROME_PATH, args: ["--no-sandbox"] });
let failures = 0;
try {
  const page = await browser.newPage();
  await page.setBypassCSP(true); // hanya agar axe dapat disuntikkan
  if (A11Y_USER) {
    await page.goto(BASE_URL, { waitUntil: "networkidle0" });
    const status = await page.evaluate(
      async (username, password) =>
        (await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) })).status,
      A11Y_USER,
      A11Y_PASSWORD
    );
    if (status !== 200) throw new Error(`login gagal: ${status}`);
  }
  for (const width of [1366, 390]) {
    await page.setViewport({ width, height: 844 });
    for (const path of pages) {
      await page.goto(BASE_URL + path, { waitUntil: "networkidle0" });
      await page.addScriptTag({ content: axe });
      const result = await page.evaluate(async () => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        violations: (await window.axe.run()).violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")} (${v.nodes.length})`),
      }));
      const problems = [...result.violations, ...(result.overflow ? ["layout: gulir horizontal"] : [])];
      failures += problems.length;
      console.log(`${problems.length ? "FAIL" : "ok  "} ${width}px ${path}`);
      problems.forEach((p) => console.log(`       ${p}`));
    }
  }
} finally {
  await browser.close();
}
process.exitCode = failures ? 1 : 0;
