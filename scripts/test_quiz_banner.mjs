import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });

  // Pilih Week 2 (Luas Lingkaran)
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

  // Pilih LANGGAM (rank 1)
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const stdBtn = btns.find((b) => b.textContent && b.textContent.includes("Cari berdasarkan Nama"));
    if (stdBtn) stdBtn.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  const searchInput = await page.$('input[placeholder*="Ketik NIM"]');
  if (searchInput) {
    await searchInput.type("LANGGAM");
    await new Promise((r) => setTimeout(r, 400));
  }
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const std = btns.find((b) => b.textContent && b.textContent.includes("108072600014"));
    if (std) std.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "screenshots/quiz_student_banner_rank1.png" });
  console.log("Captured quiz_student_banner_rank1.png");

  // Ganti ke ABIZAR (rank 2)
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const stdBtn = btns.find((b) => b.textContent && b.textContent.includes("LANGGAM"));
    if (stdBtn) stdBtn.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  const search2 = await page.$('input[placeholder*="Ketik NIM"]');
  if (search2) {
    await search2.click({ clickCount: 3 });
    await search2.type("ABIZAR");
    await new Promise((r) => setTimeout(r, 400));
  }
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const std = btns.find((b) => b.textContent && b.textContent.includes("108072600030"));
    if (std) std.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "screenshots/quiz_student_banner_rank2.png" });
  console.log("Captured quiz_student_banner_rank2.png");

  await browser.close();
}
run().catch((e) => { console.error(e); process.exit(1); });
