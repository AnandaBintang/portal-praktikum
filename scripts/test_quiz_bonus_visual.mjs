import puppeteer from 'puppeteer-core';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/snap/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();

  // 1. Dashboard asprak IF dengan badge quiz
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto('http://127.0.0.1:5230/informatika', { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const loginBtn = btns.find(b => b.textContent.includes('Login Asprak') || b.textContent.includes('Login'));
    if (loginBtn) loginBtn.click();
  });
  await page.waitForSelector('.fixed.inset-0 input[type="text"]');
  await page.type('.fixed.inset-0 input[type="text"]', 'asprak.if');
  await page.type('.fixed.inset-0 input[type="password"]', process.env.UI_PASSWORD);
  await page.click('.fixed.inset-0 button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes('Dashboard Monitoring'));
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: 'screenshots/quiz_dashboard_badge_desktop.png' });
  console.log("Captured quiz_dashboard_badge_desktop.png");

  // 2. Buka modal Bonus Quiz
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const quizBtn = btns.find(b => b.textContent.includes('Bonus Quiz'));
    if (quizBtn) quizBtn.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes('Bonus Quiz Mingguan'));
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'screenshots/quiz_bonus_modal_desktop.png' });
  console.log("Captured quiz_bonus_modal_desktop.png");

  // 3. Modal di mobile
  await page.setViewport({ width: 375, height: 812 });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'screenshots/quiz_bonus_modal_mobile.png' });
  console.log("Captured quiz_bonus_modal_mobile.png");

  await browser.close();
  console.log("Quiz bonus screenshots done!");
}

run().catch((err) => {
  console.error("Screenshot failed:", err);
  process.exit(1);
});
