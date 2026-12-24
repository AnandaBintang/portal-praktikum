import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();

  // Test 1: Login with BD account from /informatika
  console.log("=== TEST 1: Login with BD account from /informatika ===");
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/informatika", { waitUntil: "networkidle2" });

  // Click Login Asprak
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const loginBtn = btns.find((b) => b.textContent && b.textContent.includes("Login"));
    if (loginBtn) loginBtn.click();
  });
  await new Promise((r) => setTimeout(r, 400));

  await page.type('input[placeholder="admin"]', "asprak.bd01");
  await page.type('input[type="password"]', process.env.UI_PASSWORD);
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 800));

  const url1 = page.url();
  console.log("URL after login as asprak.bd01:", url1);
  if (!url1.includes("/bisnis-digital")) {
    throw new Error(`Expected /bisnis-digital but got ${url1}`);
  }
  await page.screenshot({ path: "screenshots/cross_login_bd_from_infor.png" });
  console.log("Captured cross_login_bd_from_infor.png");

  // Test 2: Login with Informatika account from /bisnis-digital
  console.log("=== TEST 2: Login with Informatika account from /bisnis-digital ===");
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });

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

  const url2 = page.url();
  console.log("URL after login as asprak.if:", url2);
  if (!url2.includes("/informatika")) {
    throw new Error(`Expected /informatika but got ${url2}`);
  }
  await page.screenshot({ path: "screenshots/cross_login_infor_from_bd.png" });
  console.log("Captured cross_login_infor_from_bd.png");

  // Test 3: Login with BD 05-05 account from root /
  console.log("=== TEST 3: Login with BD 05-05 account from root / ===");
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/", { waitUntil: "networkidle2" });

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const loginBtn = btns.find((b) => b.textContent && b.textContent.includes("Login"));
    if (loginBtn) loginBtn.click();
  });
  await new Promise((r) => setTimeout(r, 400));

  await page.type('input[placeholder="admin"]', "asprak.bd05");
  await page.type('input[type="password"]', process.env.UI_PASSWORD);
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 800));

  const url3 = page.url();
  console.log("URL after login as asprak.bd05 from root:", url3);
  if (!url3.includes("/bisnis-digital")) {
    throw new Error(`Expected /bisnis-digital but got ${url3}`);
  }
  await page.screenshot({ path: "screenshots/login_bd05_from_root.png" });
  console.log("Captured login_bd05_from_root.png");

  await browser.close();
  console.log("All cross-prodi login tests passed successfully!");
}

run().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
