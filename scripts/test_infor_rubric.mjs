import puppeteer from "puppeteer-core";
import fs from "node:fs";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();

  // 1. Backup existing submissions
  const originalSubmissions = fs.readFileSync("./data/submissions.json", "utf-8");

  // 1. Inject test submissions for real Informatika students
  const sampleSubs = [
    {
      id: "sub-test-if-high",
      assignmentId: "week-01",
      studentNim: "108072600098",
      studentName: "ABHIZAR IBNU PRAJATAMA",
      studentClass: "IF-50-REG-04",
      submittedAt: new Date().toISOString(),
      fileName: "Tugas_Week1_Abhizar.pdf",
      filePath: "/uploads/submissions/test.pdf",
      fileSize: "245.0 KB",
      isLate: false,
      daysLate: 0,
      penaltyPoints: 0,
      rawScore: 95,
      finalScore: 95,
      feedback: "Implementasi rumus luas lingkaran dan konversi suhu sangat rapi dan lengkap.",
      status: "GRADED",
      gradedAt: new Date().toISOString(),
      gradedBy: "AI 9Router (Draft Rekomendasi)",
      isAiIndicated: false,
      aiIndicatedReason: "",
    },
    {
      id: "sub-test-if-remidi",
      assignmentId: "week-01",
      studentNim: "108072600030",
      studentName: "ABIZAR AL FARIZKY",
      studentClass: "IF-50-REG-04",
      submittedAt: new Date().toISOString(),
      fileName: "Tugas_Week1_Abizar.pdf",
      filePath: "/uploads/submissions/test2.pdf",
      fileSize: "180.0 KB",
      isLate: false,
      daysLate: 0,
      penaltyPoints: 0,
      rawScore: 60,
      finalScore: 60,
      feedback: "Jawaban salah, kode tidak lengkap dan tidak ada pembahasan flow program.",
      status: "GRADED",
      gradedAt: new Date().toISOString(),
      gradedBy: "AI 9Router (Draft Rekomendasi)",
      isAiIndicated: false,
      aiIndicatedReason: "",
    },
  ];

  fs.writeFileSync("./data/submissions.json", JSON.stringify(sampleSubs, null, 2));

  try {
    // Navigate to /informatika
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
    await page.evaluate(() => localStorage.clear());
    await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
    await page.waitForSelector("button");

    // Click Login
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const b = btns.find((el) => el.textContent && el.textContent.includes("Login"));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 600));

    // Fill login asprak.if
    const textInput = await page.$('input[type="text"]');
    const passInput = await page.$('input[type="password"]');
    if (textInput && passInput) {
      await textInput.click({ clickCount: 3 });
      await textInput.type("asprak.if");
      await passInput.click({ clickCount: 3 });
      await passInput.type(process.env.UI_PASSWORD);
      await page.keyboard.press("Enter");
      await new Promise((r) => setTimeout(r, 1500));
    }

    // Scroll table into view
    await page.evaluate(() => {
      const el = document.querySelector("table");
      if (el) el.scrollIntoView({ behavior: "instant", block: "start" });
    });
    await new Promise((r) => setTimeout(r, 500));

    // Capture table screenshot
    await page.screenshot({ path: "screenshots/infor_asprak_table_remidi_verified.png" });
    console.log("Captured infor_asprak_table_remidi_verified.png");

    // Click 'Review & Nilai' for ABIZAR AL FARIZKY (second button)
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const reviewBtns = btns.filter((b) => b.textContent && b.textContent.includes("Review & Nilai"));
      if (reviewBtns.length > 1) {
        reviewBtns[1].click();
      } else if (reviewBtns.length > 0) {
        reviewBtns[0].click();
      }
    });
    await new Promise((r) => setTimeout(r, 800));

    // Capture Grading Modal screenshot showing Informatika Rubric
    await page.screenshot({ path: "screenshots/infor_grading_modal_rubric_verified.png" });
    console.log("Captured infor_grading_modal_rubric_verified.png");

    // Test clicking Tier 1 (90 - 100) card button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const tier1Btn = btns.find(
        (el) => el.textContent && el.textContent.includes("90 - 100") && el.textContent.includes("Lengkap & Benar")
      );
      if (tier1Btn) tier1Btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));

    // Capture updated modal screenshot
    await page.screenshot({ path: "screenshots/infor_grading_modal_after_tier_click.png" });
    console.log("Captured infor_grading_modal_after_tier_click.png");

    // Mobile viewport
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: "screenshots/infor_grading_modal_mobile.png" });
    console.log("Captured infor_grading_modal_mobile.png");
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
