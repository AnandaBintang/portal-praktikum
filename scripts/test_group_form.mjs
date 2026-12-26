import puppeteer from "puppeteer-core";

async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/snap/bin/chromium",
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5230/bisnis-digital", { waitUntil: "networkidle2" });

  // 1. Pilih kelas 05-01
  await page.waitForSelector("button");
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    const cls = btns.find((b) => (b.textContent || "").includes("05-01Kelas"));
    if (cls) cls.click();
  });
  await new Promise((r) => setTimeout(r, 800));

  // 2. Pilih tugas Mini Project ERD (grup) DULU sebelum ketua
  const clickByText = async (frag, timeoutMs = 3000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const hit = await page.evaluate((f) => {
        const btns = Array.from(document.querySelectorAll("button"));
        const el = btns.find((b) => (b.textContent || "").includes(f));
        if (el) { el.click(); return true; }
        return false;
      }, frag);
      if (hit) return true;
      await new Promise((r) => setTimeout(r, 300));
    }
    return false;
  };
  console.log("DD_TUGAS:", await clickByText("Pilih pekan tugas"));
  await new Promise((r) => setTimeout(r, 800));
  // Pilih item Week 5 (Mini Project ERD & Normalisasi)
  const pickTugas = await page.evaluate(() => {
    const btns2 = Array.from(document.querySelectorAll("button"));
    const el = btns2.find((b) => (b.textContent || "").includes("Mini Project"));
    if (el) { el.click(); return "ok:" + (el.textContent || "").slice(0, 30); }
    return "fail:" + btns2.length;
  });
  console.log("PICK_TUGAS:", pickTugas);
  await new Promise((r) => setTimeout(r, 1000));

  // 3. Pilih ketua
  console.log("DD_SISWA:", await clickByText("Cari berdasarkan Nama"));
  await new Promise((r) => setTimeout(r, 600));
  const si = await page.$('input[placeholder*="Ketik NIM"]');
  if (si) { await si.type("BRYKSON"); await new Promise((r) => setTimeout(r, 500)); }
  console.log("PICK_KETUA:", await clickByText("108112500013"));
  await new Promise((r) => setTimeout(r, 1000));

  const html1 = await page.content();
  console.log("GROUP_PANEL:", html1.includes("Anggota Kelompok") ? "ADA" : "TIDAK");

  // 4. Buka dropdown anggota + centang 2
  console.log("DD_ANGGOTA:", await clickByText("centang anggota kelompok"));
  await new Promise((r) => setTimeout(r, 600));
  const picked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll("button"));
    let n = 0;
    for (const b of btns) {
      const t = b.textContent || "";
      if (t.includes("05-01") && /\d{12}/.test(t) && !t.includes("108112500013")) {
        b.click();
        if (++n >= 2) break;
      }
    }
    return n;
  });
  console.log("DIPILIH:", picked);
  await new Promise((r) => setTimeout(r, 600));
  await page.screenshot({ path: "/home/ubuntu/group_form_check.png" });
  console.log("SHOT OK");
  await browser.close();
}

run().catch((e) => { console.error("ERR", e.message); process.exit(1); });
