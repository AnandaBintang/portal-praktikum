import puppeteer from "puppeteer-core";
async function run() {
  const browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH || "/snap/bin/chromium", args: ["--no-sandbox"]});
  const page = await browser.newPage();
  await page.setViewport({width: 1280, height: 800});
  await page.goto("https://showcase.star-project.web.id/", {waitUntil: "networkidle2"});
  await page.screenshot({path: "/home/ubuntu/showcase_desktop.png"});
  await page.setViewport({width: 390, height: 844});
  await page.goto("https://showcase.star-project.web.id/", {waitUntil: "networkidle2"});
  await page.screenshot({path: "/home/ubuntu/showcase_mobile.png"});
  console.log("SHOT OK");
  await browser.close();
}
run().catch((e) => { console.error("ERR", e.message); process.exit(1); });
