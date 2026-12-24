import puppeteer from "puppeteer-core";
import fs from "node:fs";

async function run() {
  const dummyPdfPath = "/tmp/test_revisi_abizar.pdf";
  fs.writeFileSync(
    dummyPdfPath,
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000052 00000 n\n0000000101 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF"
  );

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });

  // 1. Select Assignment Week 1
  await page.waitForSelector("button");
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const asgBtn = btns.find((b) => b.textContent && b.textContent.includes("Pilih pekan tugas"));
    if (asgBtn) asgBtn.click();
  });
  await new Promise((r) => setTimeout(r, 500));

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const weekBtn = btns.find((b) => b.textContent && b.textContent.includes("Luas Lingkaran"));
    if (weekBtn) weekBtn.click();
  });
  await new Promise((r) => setTimeout(r, 500));

  // 2. Select Student Abizar Al Farizky (108072600030)
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const stdBtn = btns.find((b) => b.textContent && b.textContent.includes("Cari berdasarkan Nama"));
    if (stdBtn) stdBtn.click();
  });
  await new Promise((r) => setTimeout(r, 500));

  const searchInput = await page.$('input[placeholder*="Ketik NIM"]');
  if (searchInput) {
    await searchInput.type("ABIZAR");
    await new Promise((r) => setTimeout(r, 400));
  }

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const abizar = btns.find((b) => b.textContent && b.textContent.includes("108072600030"));
    if (abizar) abizar.click();
  });
  await new Promise((r) => setTimeout(r, 800));

  // 3. Capture screenshot of Warning Card
  await page.screenshot({ path: "screenshots/resubmit_warning_banner_visible.png" });
  console.log("Captured resubmit_warning_banner_visible.png");

  // 4. Attach new PDF file
  const fileInput = await page.$('input[type="file"]');
  if (fileInput) {
    await fileInput.uploadFile(dummyPdfPath);
  }
  await new Promise((r) => setTimeout(r, 500));

  // 5. Click submit button to trigger confirmation modal
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const submitBtn = btns.find((b) => b.textContent && b.textContent.includes("Kirim Ulang"));
    if (submitBtn) submitBtn.click();
  });
  await new Promise((r) => setTimeout(r, 800));

  // 6. Capture screenshot of Confirmation Modal
  await page.screenshot({ path: "screenshots/resubmit_confirm_modal_visible.png" });
  console.log("Captured resubmit_confirm_modal_visible.png");

  // 7. Mobile Viewport test
  await page.setViewport({ width: 375, height: 812 });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: "screenshots/resubmit_confirm_modal_mobile.png" });
  console.log("Captured resubmit_confirm_modal_mobile.png");

  // 8. Click Batal & Kembali to dismiss modal safely
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const cancelBtn = btns.find((b) => b.textContent && b.textContent.includes("Batal"));
    if (cancelBtn) cancelBtn.click();
  });
  await new Promise((r) => setTimeout(r, 400));

  await browser.close();
  console.log("All resubmission checks completed successfully!");
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
