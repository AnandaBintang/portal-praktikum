import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const screenshotsDir = path.resolve("screenshots");
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  const page = await browser.newPage();

  // 1. Landing Page Desktop
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto("http://127.0.0.1:5230/", { waitUntil: "networkidle0" });
  await page.screenshot({ path: path.join(screenshotsDir, "landing_multicourse_desktop.png") });
  console.log("Captured landing_multicourse_desktop.png");

  // 2. Landing Page Mobile
  await page.setViewport({ width: 375, height: 812 });
  await page.screenshot({ path: path.join(screenshotsDir, "landing_multicourse_mobile.png") });
  console.log("Captured landing_multicourse_mobile.png");

  // 3. Bisnis Digital Desktop
  await page.setViewport({ width: 1280, height: 1100 });
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle0" });
  await page.screenshot({ path: path.join(screenshotsDir, "bd_template_desktop.png"), fullPage: true });
  console.log("Captured bd_template_desktop.png");

  // 4. Bisnis Digital Mobile
  await page.setViewport({ width: 375, height: 812 });
  await page.screenshot({ path: path.join(screenshotsDir, "bd_template_mobile.png"), fullPage: true });
  console.log("Captured bd_template_mobile.png");

  // 5. Informatika Desktop
  await page.setViewport({ width: 1280, height: 1100 });
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle0" });
  await page.screenshot({ path: path.join(screenshotsDir, "infor_guidelines_desktop.png"), fullPage: true });
  console.log("Captured infor_guidelines_desktop.png");

  // 6. Informatika Mobile
  await page.setViewport({ width: 375, height: 812 });
  await page.screenshot({ path: path.join(screenshotsDir, "infor_guidelines_mobile.png"), fullPage: true });
  console.log("Captured infor_guidelines_mobile.png");

  await browser.close();
  console.log("All screenshots captured successfully.");
}

run().catch((err) => {
  console.error("Error capturing screenshots:", err);
  process.exit(1);
});
