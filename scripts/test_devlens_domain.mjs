import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  
  // Desktop
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto("https://devlens.star-project.web.id/", { waitUntil: "networkidle2" });
  await page.screenshot({ path: "screenshots/devlens_desktop_live.png" });
  console.log("Captured devlens_desktop_live.png");

  // Mobile
  await page.setViewport({ width: 375, height: 812, isMobile: true });
  await page.screenshot({ path: "screenshots/devlens_mobile_live.png" });
  console.log("Captured devlens_mobile_live.png");

  await browser.close();
}

run().catch((err) => {
  console.error("Test error:", err);
  process.exit(1);
});
