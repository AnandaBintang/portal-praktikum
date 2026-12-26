import puppeteer from 'puppeteer-core';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/snap/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  // 1. Bisnis Digital Student View with Class 05-01 selected
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });
  
  // Click class 05-01
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const b0501 = btns.find(b => b.textContent.includes('05-01'));
    if (b0501) b0501.click();
  });
  await new Promise(r => setTimeout(r, 400));

  // Open student dropdown to verify students list
  await page.evaluate(() => {
    const studentCard = document.querySelectorAll('button');
    const dropdownBtn = Array.from(studentCard).find(b => b.textContent.includes('Cari berdasarkan Nama atau NIM'));
    if (dropdownBtn) dropdownBtn.click();
  });
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: 'screenshots/bd_student_0501_dropdown_open.png' });
  console.log("Captured bd_student_0501_dropdown_open.png");

  // 2. Asprak BD Dashboard showing total 118 students
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const loginBtn = btns.find(b => b.textContent.includes('Login Asprak') || b.textContent.includes('Login'));
    if (loginBtn) loginBtn.click();
  });

  await page.waitForSelector('.fixed.inset-0 input[type="text"]');
  await page.type('.fixed.inset-0 input[type="text"]', 'asprak.bd');
  await page.type('.fixed.inset-0 input[type="password"]', process.env.UI_PASSWORD);
  await page.click('.fixed.inset-0 button[type="submit"]');

  await page.waitForFunction(() => document.body.innerText.includes('Dashboard Monitoring'));
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: 'screenshots/bd_asprak_dashboard_118_students.png' });
  console.log("Captured bd_asprak_dashboard_118_students.png");

  await browser.close();
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
