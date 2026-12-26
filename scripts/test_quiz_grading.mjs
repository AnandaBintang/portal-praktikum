import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const loginBtn = btns.find((b) => b.textContent.includes("Login Asprak") || b.textContent.includes("Login"));
    if (loginBtn) loginBtn.click();
  });
  await page.waitForSelector('.fixed.inset-0 input[type="text"]');
  await page.type('.fixed.inset-0 input[type="text"]', "asprak.if");
  await page.type('.fixed.inset-0 input[type="password"]', process.env.UI_PASSWORD);
  await page.click('.fixed.inset-0 button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Dashboard Monitoring"));
  await new Promise((r) => setTimeout(r, 1000));

  // Klik "Review & Validasi" atau "Edit Nilai" pada baris LANGGAM (rank 1)
  await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll("tr"));
    const target = rows.find((r) => r.innerText.includes("108072600014"));
    const btn = target ? target.querySelector("button") : null;
    if (btn) btn.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Simpan & Validasi Nilai Resmi"));
  await new Promise((r) => setTimeout(r, 800));
  await page.evaluate(() => {
    const modals = Array.from(document.querySelectorAll("div"));
    const modal = modals.find(
      (d) => d.innerText.includes("Simpan & Validasi Nilai Resmi") && d.scrollHeight > 600
    );
    if (modal) modal.scrollTo(0, modal.scrollHeight);
  });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: "screenshots/quiz_grading_modal_rank1.png" });
  // DOM check: input nilai disabled?
  const check = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input[type="number"]'));
    const nilai = inputs.find(i => i.value === '100');
    return { count: inputs.length, nilaiDisabled: nilai ? nilai.disabled : 'not-found' };
  });
  console.log('DOM CHECK:', JSON.stringify(check));
  console.log("Captured quiz_grading_modal_rank1.png");
  await browser.close();
}
run().catch((e) => { console.error(e); process.exit(1); });
