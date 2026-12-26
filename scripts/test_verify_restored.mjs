import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();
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

  // Screenshot KPI cards
  await page.screenshot({ path: "screenshots/infor_restored_dashboard_kpi.png" });

  // Scroll to table and screenshot
  await page.evaluate(() => {
    const table = document.querySelector("table");
    if (table) table.scrollIntoView({ behavior: "instant", block: "start" });
  });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: "screenshots/infor_restored_dashboard_table.png" });

  await browser.close();
  console.log("Done");
}

run().catch(console.error);
