import puppeteer from "puppeteer-core";
import fs from "node:fs";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 1000 },
  });

  const page = await browser.newPage();
  const originalSubmissions = fs.readFileSync("./data/submissions.json", "utf-8");

  try {
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
    await page.evaluate(() => localStorage.clear());
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });

    // Login as asprak.if
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const loginBtn = btns.find((b) => b.textContent && b.textContent.includes("Login"));
      if (loginBtn) loginBtn.click();
    });
    await new Promise((r) => setTimeout(r, 400));

    await page.type('input[placeholder="admin"]', "asprak.if");
    await page.type('input[type="password"]', process.env.UI_PASSWORD);
    await page.keyboard.press("Enter");
    await new Promise((r) => setTimeout(r, 800));

    // Scroll to monitoring table
    await page.evaluate(() => {
      const table = document.querySelector("table");
      if (table) table.scrollIntoView({ behavior: "instant", block: "start" });
    });
    await new Promise((r) => setTimeout(r, 300));

    await page.screenshot({ path: "screenshots/table_unvalidated_proof.png" });
    console.log("Captured table_unvalidated_proof.png");

    // Open modal for Abizar
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tr"));
      const abizarRow = rows.find((r) => r.textContent && r.textContent.includes("ABIZAR AL FARIZKY"));
      const btn = abizarRow.querySelector("button");
      btn.click();
    });
    await new Promise((r) => setTimeout(r, 500));

    // Scroll modal down to see button
    await page.evaluate(() => {
      const modalScroll = document.querySelector(".max-h-\\[90vh\\]");
      if (modalScroll) modalScroll.scrollTop = modalScroll.scrollHeight;
    });
    await new Promise((r) => setTimeout(r, 300));

    await page.screenshot({ path: "screenshots/modal_bottom_proof.png" });
    console.log("Captured modal_bottom_proof.png");

    // Select Tier 2 (85) and submit
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const tier2Btn = btns.find((b) => b.textContent && b.textContent.includes("80 - 89"));
      if (tier2Btn) tier2Btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));

    await page.evaluate(() => {
      const submitBtn = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent && b.textContent.includes("Simpan & Validasi")
      );
      submitBtn.click();
    });
    await new Promise((r) => setTimeout(r, 1200));

    // Scroll back to table
    await page.evaluate(() => {
      const table = document.querySelector("table");
      if (table) table.scrollIntoView({ behavior: "instant", block: "start" });
    });
    await new Promise((r) => setTimeout(r, 300));

    await page.screenshot({ path: "screenshots/table_validated_proof.png" });
    console.log("Captured table_validated_proof.png");
  } finally {
    fs.writeFileSync("./data/submissions.json", originalSubmissions);
    await browser.close();
  }
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
