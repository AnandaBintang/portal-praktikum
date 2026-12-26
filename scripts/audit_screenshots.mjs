import puppeteer from "puppeteer-core";
import fs from "fs";

const viewports = [
  { name: "mobile", width: 390, height: 844, isMobile: true },
  { name: "tablet", width: 768, height: 1024, isMobile: false },
  { name: "laptop", width: 1280, height: 800, isMobile: false },
  { name: "desktop", width: 1440, height: 900, isMobile: false },
];

fs.mkdirSync("screenshots", { recursive: true });

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    headless: "new",
  });

  const page = await browser.newPage();

  // 1. Student Portal on Mobile & Desktop (full page to see all cards + Kirim button)
  for (const vp of viewports) {
    await page.setViewport({ width: vp.width, height: vp.height, isMobile: vp.isMobile });
    await page.goto("http://127.0.0.1:5230/", { waitUntil: "networkidle0" });
    await page.screenshot({ path: `screenshots/student_${vp.name}.png`, fullPage: true });
  }

  // 2. Asprak Dashboard (sesi asli dari server)
  await page.evaluate(
    (username, password) => fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) }),
    process.env.UI_USER || "admin",
    process.env.UI_PASSWORD
  );

  for (const vp of viewports) {
    await page.setViewport({ width: vp.width, height: vp.height, isMobile: vp.isMobile });
    await page.goto("http://127.0.0.1:5230/", { waitUntil: "networkidle0" });
    // Switch to Asprak tab if needed
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const asprakBtn = btns.find((b) => b.textContent && b.textContent.includes("Dashboard Asprak"));
      if (asprakBtn) asprakBtn.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    await page.screenshot({ path: `screenshots/asprak_${vp.name}.png`, fullPage: false });
  }

  await browser.close();
  console.log("All responsiveness audit screenshots captured.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
