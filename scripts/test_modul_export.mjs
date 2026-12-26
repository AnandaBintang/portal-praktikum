// Tombol Export dan dialog "belum divalidasi" di Dashboard Monitoring. Tidak mengubah data:
// hanya jawaban format=json yang dipalsukan agar kedua cabang dialog bisa diuji.
// Pakai: BASE_URL=... CHROME_PATH=... UI_USER=... UI_PASSWORD=... node scripts/test_modul_export.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const { BASE_URL = "http://127.0.0.1:5230", CHROME_PATH, UI_USER, UI_PASSWORD } = process.env;
if (!CHROME_PATH || !UI_USER || !UI_PASSWORD) throw new Error("Setel CHROME_PATH, UI_USER, dan UI_PASSWORD.");

const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "export-modul-"));
const files = () => fs.readdirSync(downloads).filter((f) => !f.endsWith(".crdownload"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFile = async (ext) => {
  for (let i = 0; i < 100; i += 1, await sleep(100)) {
    if (files().some((f) => new RegExp(`^Nilai_Modul_.+\\.${ext}$`).test(f))) return;
  }
  assert.fail(`berkas .${ext} tidak terunduh: ${files().join(", ") || "(kosong)"}`);
};

const browser = await puppeteer.launch({ executablePath: CHROME_PATH, args: ["--no-sandbox"] });
try {
  const session = await browser.target().createCDPSession();
  await session.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 844 });
  await page.goto(BASE_URL, { waitUntil: "networkidle0" });
  const status = await page.evaluate(
    async (username, password) =>
      (await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) })).status,
    UI_USER,
    UI_PASSWORD
  );
  assert.equal(status, 200, "login gagal");

  let unvalidated = [{ modul: "Modul 2", count: 4 }];
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (/\/api\/rekap\/modul\?.*format=json/.test(req.url())) {
      void req.respond({ contentType: "application/json", body: JSON.stringify({ success: true, data: { unvalidated } }) });
    } else void req.continue();
  });
  await page.goto(`${BASE_URL}/informatika?view=dashboard`, { waitUntil: "networkidle0" });

  const exportAs = async (format) => {
    await (await page.waitForSelector("summary ::-p-text(Export)")).click();
    await (await page.waitForSelector(`details[open] button ::-p-text(${format})`)).click();
  };

  await exportAs("CSV");
  const dialog = await page.waitForSelector("dialog[open]");
  assert.match(await dialog.evaluate((el) => el.textContent), /Modul 2: 4 belum divalidasi/);
  await (await dialog.waitForSelector("button ::-p-text(Batal)")).click();
  await sleep(1000);
  assert.deepEqual(files(), [], "Batal tidak boleh mengunduh");

  await exportAs("CSV");
  await (await page.waitForSelector("dialog[open] button ::-p-text(Tetap export)")).click();
  await waitFile("csv");

  unvalidated = [];
  for (const format of ["XLSX", "PDF"]) {
    await exportAs(format);
    await waitFile(format.toLowerCase());
    assert.equal(await page.$("dialog[open]"), null, "tanpa dialog bila semua sudah divalidasi");
  }
  console.log("ok   export Modul di browser");
} finally {
  await browser.close();
  fs.rmSync(downloads, { recursive: true, force: true });
}
