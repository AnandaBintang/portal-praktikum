import puppeteer from "puppeteer-core";
import fs from "node:fs";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();
  const subFile = "data/submissions.json";
  const originalSubmissions = fs.readFileSync(subFile, "utf-8");

  const testSub = {
    id: "sub-test-bd-rubric",
    assignmentId: "week-01-bd-01-02",
    studentNim: "104052400136",
    studentName: "Muhammad Irfan Basuki",
    studentClass: "05-02",
    submittedAt: "2026-09-29T10:00:00.000Z",
    fileName: "Laporan_Praktikum_Week1_104052400136.pdf",
    filePath: "/uploads/submissions/test.pdf",
    fileSize: "1.2 MB",
    isLate: false,
    daysLate: 0,
    penaltyPoints: 0,
    rawScore: 85.7,
    rubricScores: {
      strukturLaporan: 85,
      tugasGuided: 90,
      tugasUnguided: 88,
      analisisPemahaman: 80,
      kreativitasInisiatif: 78,
    },
    finalScore: 85.7,
    feedback: "Laporan rapi, modul XAMPP berjalan lancar, dan ERD Draw.io terstruktur baik.",
    isAiIndicated: false,
    aiIndicatedReason: "",
    status: "GRADED",
    gradedAt: "2026-09-29T10:05:00.000Z",
    gradedBy: "AI 9Router (Draft Rekomendasi)",
  };

  const testSubRemidi = {
    id: "sub-test-bd-remidi",
    assignmentId: "week-01-bd-01-02",
    studentNim: "108112500010",
    studentName: "ADINDA FEBRINA KHARISMA W",
    studentClass: "05-02",
    submittedAt: "2026-09-29T10:10:00.000Z",
    fileName: "Laporan_Praktikum_Week1_Adinda.pdf",
    filePath: "/uploads/submissions/test2.pdf",
    fileSize: "850 KB",
    isLate: false,
    daysLate: 0,
    penaltyPoints: 0,
    rawScore: 54.0,
    rubricScores: {
      strukturLaporan: 60,
      tugasGuided: 50,
      tugasUnguided: 55,
      analisisPemahaman: 55,
      kreativitasInisiatif: 50,
    },
    finalScore: 54.0,
    feedback: "Tugas guided belum memuat screenshot phpMyAdmin, ERD belum dinormalisasi.",
    isAiIndicated: false,
    aiIndicatedReason: "",
    status: "GRADED",
    gradedAt: "2026-09-29T10:12:00.000Z",
    gradedBy: "AI 9Router (Draft Rekomendasi)",
  };

  fs.writeFileSync(subFile, JSON.stringify([testSub, testSubRemidi], null, 2));

  try {
    await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
    await page.waitForSelector("button");

    // Login Asprak
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const b = btns.find((el) => el.textContent && el.textContent.includes("Login Asprak"));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 600));

    const textInput = await page.$('input[type="text"]');
    const passInput = await page.$('input[type="password"]');
    if (textInput && passInput) {
      await textInput.type("asprak.bd");
      await passInput.type(process.env.UI_PASSWORD);
      await page.keyboard.press("Enter");
      await new Promise((r) => setTimeout(r, 1500));
    }

    // Filter by class 05-02 in dashboard
    await page.evaluate(() => {
      const selects = Array.from(document.querySelectorAll("select"));
      for (const sel of selects) {
        const has0502 = Array.from(sel.options).some((o) => o.value === "05-02");
        if (has0502) {
          sel.value = "05-02";
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          break;
        }
      }
    });
    await new Promise((r) => setTimeout(r, 600));

    // Scroll table into view
    await page.evaluate(() => {
      const table = document.querySelector("table");
      if (table) table.scrollIntoView({ behavior: "instant", block: "start" });
    });
    await new Promise((r) => setTimeout(r, 500));

    await page.screenshot({ path: "screenshots/bd_asprak_table_remidi_verified.png" });
    console.log("Captured bd_asprak_table_remidi_verified.png");
  } finally {
    await browser.close();
    // Restore original submissions
    fs.writeFileSync(subFile, originalSubmissions);
  }
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
