import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();

  async function loginAs(username, password) {
    await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
    await page.evaluate(() => {
      localStorage.clear();
    });
    await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
    await page.waitForSelector("button");

    // Click Login
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const b = btns.find((el) => el.textContent && el.textContent.includes("Login"));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 600));

    const textInput = await page.$('input[type="text"]');
    const passInput = await page.$('input[type="password"]');
    if (textInput && passInput) {
      await textInput.click({ clickCount: 3 });
      await textInput.type(username);
      await passInput.click({ clickCount: 3 });
      await passInput.type(password);
      await page.keyboard.press("Enter");
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  try {
    // 1. Test asprak.bd05 (Only class 05-05)
    await loginAs("asprak.bd05", process.env.UI_PASSWORD);
    await page.screenshot({ path: "screenshots/rbac_asprak_bd05_isolated.png" });
    console.log("Captured rbac_asprak_bd05_isolated.png");

    // 2. Test dosen.bd01 (Only class 05-01)
    await loginAs("dosen.bd01", process.env.UI_PASSWORD);
    await page.screenshot({ path: "screenshots/rbac_dosen_bd01_isolated.png" });
    console.log("Captured rbac_dosen_bd01_isolated.png");

    // 3. Test admin (Can access all classes)
    await loginAs("admin", process.env.UI_PASSWORD);
    await page.screenshot({ path: "screenshots/rbac_admin_all_classes.png" });
    console.log("Captured rbac_admin_all_classes.png");
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
