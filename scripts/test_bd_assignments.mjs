import puppeteer from 'puppeteer-core';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/snap/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  // 1. Bisnis Digital Student Portal: Select Class 05-01 and select Week 1
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });
  
  // Click class 05-01
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const b0501 = btns.find(b => b.textContent.includes('05-01'));
    if (b0501) b0501.click();
  });
  await new Promise(r => setTimeout(r, 400));

  // Open Week dropdown
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const weekBtn = btns.find(b => b.textContent.includes('Pilih pekan tugas praktikum'));
    if (weekBtn) weekBtn.click();
  });
  await new Promise(r => setTimeout(r, 400));

  // Click the assignment in dropdown
  await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('button'));
    const asgItem = items.find(b => b.textContent.includes('Instalasi XAMPP'));
    if (asgItem) asgItem.click();
  });
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: 'screenshots/bd_student_0501_week1_selected.png' });
  console.log("Captured bd_student_0501_week1_selected.png");

  // 2. Bisnis Digital Student Portal: Select Class 05-05 and select Week 1
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const b0505 = btns.find(b => b.textContent.includes('05-05'));
    if (b0505) b0505.click();
  });
  await new Promise(r => setTimeout(r, 400));

  // Open Week dropdown
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const weekBtn = btns.find(b => b.textContent.includes('Pilih pekan tugas praktikum'));
    if (weekBtn) weekBtn.click();
  });
  await new Promise(r => setTimeout(r, 400));

  // Click the assignment in dropdown
  await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('button'));
    const asgItem = items.find(b => b.textContent.includes('Instalasi XAMPP'));
    if (asgItem) asgItem.click();
  });
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: 'screenshots/bd_student_0505_week1_selected.png' });
  console.log("Captured bd_student_0505_week1_selected.png");

  // 3. Asprak Dashboard view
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
  await page.screenshot({ path: 'screenshots/bd_asprak_dashboard_with_assignments.png' });
  console.log("Captured bd_asprak_dashboard_with_assignments.png");

  await browser.close();
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
