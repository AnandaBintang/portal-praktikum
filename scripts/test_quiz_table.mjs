import puppeteer from 'puppeteer-core';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/snap/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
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
  // Scroll tabel ke tengah
  await page.evaluate(() => {
    const el = document.body.innerText.includes('LANGGAM') ? document.body : document.body;
    window.scrollTo(0, 900);
  });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'screenshots/quiz_table_badges.png' });
  console.log("Captured quiz_table_badges.png");

  // Filter QUIZ_BONUS
  await page.evaluate(() => {
    const sel = document.querySelector('select');
    if (sel) {
      sel.value = 'QUIZ_BONUS';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: 'screenshots/quiz_table_filter.png' });
  console.log("Captured quiz_table_filter.png");

  await browser.close();
}
run().catch((e) => { console.error(e); process.exit(1); });
