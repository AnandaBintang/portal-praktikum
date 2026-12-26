import puppeteer from "puppeteer-core";
import path from "path";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    headless: true,
  });

  const screenshotsDir = "/home/ubuntu/workspace/projects/praktikum-alpro/screenshots";

  // 1. Landing Page Desktop
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 850 });
  await page.goto("http://127.0.0.1:5230/", { waitUntil: "networkidle2" });
  await page.screenshot({ path: path.join(screenshotsDir, "portal_landing_desktop.png") });

  // 2. Informatika Portal Desktop
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.waitForSelector("a[download]", { timeout: 10000 });
  await page.screenshot({ path: path.join(screenshotsDir, "portal_infor_template_desktop.png") });

  // 3. Informatika Portal Mobile (375x812)
  const mobilePage = await browser.newPage();
  await mobilePage.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  await mobilePage.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await mobilePage.waitForSelector("a[download]", { timeout: 10000 });
  await mobilePage.screenshot({ path: path.join(screenshotsDir, "portal_infor_template_mobile.png") });

  // 4. Bisnis Digital Portal Desktop
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
  await page.waitForSelector("a[download]", { timeout: 10000 });
  await page.screenshot({ path: path.join(screenshotsDir, "portal_bd_template_desktop.png") });

  await browser.close();
  console.log("Screenshots captured successfully!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
