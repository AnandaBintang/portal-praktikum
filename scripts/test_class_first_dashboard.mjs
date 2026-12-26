import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();

  try {
    await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
    await page.waitForSelector("button");

    // Login as asprak.bd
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

    // 1. Default view: Class 05-01 is selected
    await page.screenshot({ path: "screenshots/bd_asprak_class_first_0501.png" });
    console.log("Captured bd_asprak_class_first_0501.png");

    // 2. Click Class 05-05 button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const c5 = btns.find((b) => b.textContent && b.textContent.includes("Kelas 05-05"));
      if (c5) c5.click();
    });
    await new Promise((r) => setTimeout(r, 600));

    await page.screenshot({ path: "screenshots/bd_asprak_class_first_0505.png" });
    console.log("Captured bd_asprak_class_first_0505.png");

    // 3. Mobile View (375x812)
    await page.setViewport({ width: 375, height: 812 });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: "screenshots/bd_asprak_class_first_mobile.png" });
    console.log("Captured bd_asprak_class_first_mobile.png");
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
