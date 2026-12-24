import puppeteer from "puppeteer-core";
import fs from "node:fs";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();
  page.on("console", (msg) => console.log("PAGE LOG:", msg.text()));
  page.on("pageerror", (err) => console.log("PAGE ERROR:", err));

  const originalSubmissions = fs.readFileSync("./data/submissions.json", "utf-8");

  try {
    console.log("=== TEST: Clean Branding & Regrade Concept ===");
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
    await page.evaluate(() => localStorage.clear());
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });

    // 1. Login as asprak.if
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

    // Verify 9router is NOT in dashboard text
    const dashboardText = await page.evaluate(() => document.body.innerText);
    if (/9router/i.test(dashboardText)) {
      throw new Error("Found 9router in dashboard text!");
    }
    console.log("Verified: No 9Router branding in dashboard.");

    await page.screenshot({ path: "screenshots/clean_dashboard_unvalidated.png" });
    console.log("Captured clean_dashboard_unvalidated.png");

    // 2. Open Grading Modal for Abizar
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tr"));
      const abizarRow = rows.find((r) => r.textContent && r.textContent.includes("ABIZAR AL FARIZKY"));
      if (!abizarRow) throw new Error("Abizar row not found");
      const btn = abizarRow.querySelector("button");
      if (!btn) throw new Error("Button in Abizar row not found");
      btn.click();
    });
    await new Promise((r) => setTimeout(r, 600));

    // Verify modal text has no 9router and shows DRAF REKOMENDASI SISTEM
    const modalText = await page.evaluate(() => document.body.innerText);
    if (/9router/i.test(modalText)) {
      throw new Error("Found 9router in modal text!");
    }
    console.log("Verified: No 9Router branding in modal.");

    await page.screenshot({ path: "screenshots/clean_grading_modal_unvalidated.png" });
    console.log("Captured clean_grading_modal_unvalidated.png");

    // 3. Regrade & Validate: Click Tier 2 preset button (score 85) and click Simpan & Validasi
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
      if (!submitBtn) throw new Error("Submit button not found");
      submitBtn.click();
    });
    await new Promise((r) => setTimeout(r, 1200));

    // Screenshot dashboard after validation
    await page.screenshot({ path: "screenshots/dashboard_after_validation.png" });
    console.log("Captured dashboard_after_validation.png");

    // Verify Abizar row now has score 88 and Divalidasi badge
    const verifiedStatus = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll("tr"));
      const abizarRow = rows.find((r) => r.textContent && r.textContent.includes("ABIZAR AL FARIZKY"));
      if (!abizarRow) return null;
      return {
        text: abizarRow.textContent,
        hasScore88: abizarRow.textContent.includes("88"),
        hasDivalidasi: abizarRow.textContent.includes("Divalidasi"),
      };
    });

    console.log("Abizar row status after validation:", verifiedStatus);
    if (!verifiedStatus || !verifiedStatus.text.includes("85") || !verifiedStatus.hasDivalidasi) {
      throw new Error("Validation check failed for Abizar");
    }

    console.log("All clean branding and regrade tests passed successfully!");
  } finally {
    // Restore original submissions
    fs.writeFileSync("./data/submissions.json", originalSubmissions);
    await browser.close();
  }
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
