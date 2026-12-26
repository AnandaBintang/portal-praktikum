import puppeteer from 'puppeteer-core';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/snap/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();

  // 1. Informatika Student View (Desktop)
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto('http://127.0.0.1:5230/informatika', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: 'screenshots/rbac_student_informatika_desktop.png' });
  console.log("Captured rbac_student_informatika_desktop.png");

  // 2. Bisnis Digital Student View (Desktop - Class First)
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: 'screenshots/rbac_student_bd_class_first.png' });
  console.log("Captured rbac_student_bd_class_first.png");

  // 3. Bisnis Digital Student View (Mobile - 375x812)
  await page.setViewport({ width: 375, height: 812 });
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: 'screenshots/rbac_student_bd_mobile.png' });
  console.log("Captured rbac_student_bd_mobile.png");

  // 4. Asprak BD Dashboard
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto('http://127.0.0.1:5230/bisnis-digital', { waitUntil: 'networkidle2' });

  // Click Login Asprak button
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const loginBtn = btns.find(b => b.textContent.includes('Login Asprak') || b.textContent.includes('Login'));
    if (loginBtn) loginBtn.click();
  });

  await page.waitForSelector('.fixed.inset-0 input[type="text"]');
  await page.type('.fixed.inset-0 input[type="text"]', 'asprak.bd');
  await page.type('.fixed.inset-0 input[type="password"]', process.env.UI_PASSWORD);
  await page.click('.fixed.inset-0 button[type="submit"]');

  // Wait for dashboard to appear
  await page.waitForFunction(() => document.body.innerText.includes('Dashboard Monitoring'));
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: 'screenshots/rbac_asprak_bd_dashboard.png' });
  console.log("Captured rbac_asprak_bd_dashboard.png");

  // 5. Open Assignment Modal in Asprak Dashboard
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const newAsgBtn = btns.find(b => b.textContent.includes('Tugas Baru'));
    if (newAsgBtn) newAsgBtn.click();
  });

  await page.waitForFunction(() => document.body.innerText.includes('TARGET KELAS PRAKTIKUM'));
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'screenshots/rbac_assignment_modal_target_classes.png' });
  console.log("Captured rbac_assignment_modal_target_classes.png");

  await browser.close();
  console.log("All visual audit screenshots completed successfully!");
}

run().catch((err) => {
  console.error("Visual audit failed:", err);
  process.exit(1);
});
