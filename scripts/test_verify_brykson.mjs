import puppeteer from "puppeteer-core";
import path from "path";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1300 });

  // 1. Go to Bisnis Digital
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle0" });

  // 2. Click class 05-01 button
  const classBtns = await page.$$("button");
  for (const btn of classBtns) {
    const text = await page.evaluate((el) => el.textContent, btn);
    if (text && text.includes("05-01")) {
      await btn.click();
      break;
    }
  }

  await new Promise((r) => setTimeout(r, 600));

  // 3. Scroll to student dropdown area
  await page.evaluate(() => {
    window.scrollBy(0, 300);
  });
  await new Promise((r) => setTimeout(r, 300));

  // Find and click StudentSelect trigger button
  const studentDropdownTrigger = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll("button"));
    return buttons.find(b => b.textContent && b.textContent.includes("Cari berdasarkan Nama atau NIM"));
  });

  if (!studentDropdownTrigger || !studentDropdownTrigger.asElement()) {
    throw new Error("Student select trigger button not found");
  }

  await studentDropdownTrigger.asElement().click();
  await new Promise((r) => setTimeout(r, 400));

  // 4. Type Brykson into the search input
  const searchInput = await page.$("input[placeholder*='Ketik NIM atau nama']");
  if (!searchInput) {
    throw new Error("Dropdown search input not found");
  }

  await searchInput.type("Brykson");
  await new Promise((r) => setTimeout(r, 500));

  await page.screenshot({ path: path.resolve("screenshots/brykson_select_dropdown.png") });
  console.log("Captured brykson_select_dropdown.png");

  // 5. Click the filtered option
  const studentOption = await page.evaluateHandle(() => {
    const buttons = Array.from(document.querySelectorAll("button"));
    return buttons.find(b => b.textContent && b.textContent.includes("BRYKSON LUMBAN RAJA"));
  });

  if (studentOption && studentOption.asElement()) {
    await studentOption.asElement().click();
    await new Promise((r) => setTimeout(r, 400));
  } else {
    throw new Error("Student option BRYKSON LUMBAN RAJA not found in list");
  }

  await page.screenshot({ path: path.resolve("screenshots/brykson_selected_card.png") });
  console.log("Captured brykson_selected_card.png");

  await browser.close();
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
