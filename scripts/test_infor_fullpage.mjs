import puppeteer from "puppeteer-core";
import path from "path";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    headless: true,
  });

  const screenshotsDir = "/home/ubuntu/workspace/projects/praktikum-alpro/screenshots";

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1200 });
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.waitForSelector("a[download]", { timeout: 10000 });
  await page.screenshot({ path: path.join(screenshotsDir, "portal_infor_template_desktop_full.png"), fullPage: true });

  const mobilePage = await browser.newPage();
  await mobilePage.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  await mobilePage.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await mobilePage.waitForSelector("a[download]", { timeout: 10000 });
  await mobilePage.screenshot({ path: path.join(screenshotsDir, "portal_infor_template_mobile_full.png"), fullPage: true });

  await browser.close();
  console.log("Fullpage screenshots captured!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
