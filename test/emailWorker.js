/** Test Email Worker: pembersihan kutipan dan keputusan atas email masuk, dengan portal palsu. */
import assert from "node:assert/strict";
import http from "node:http";
import worker from "../workers/email-inbound/src/index.js";
import { stripReply } from "../workers/email-inbound/src/reply.js";

const QUOTED = "> === Balas di atas garis ini ===\n> Validasi dengan membalas email ini:\n> SETUJU";
const kept = "NILAI: 80\nRapikan flowchart.";
const cases = {
  "Gmail Inggris": `${kept}\n\nOn Thu, Dec 26, 2026 at 9:00 PM Portal Praktikum <notifikasi@portal.test>\nwrote:\n\n${QUOTED}`,
  "Gmail Indonesia terlipat": `${kept}\n\nPada tanggal Sab, 26 Des 2026 pukul 21.00 Portal Praktikum <\nnotifikasi@portal.test> menulis:\n${QUOTED}`,
  "Apple Mail": `${kept}\r\n\r\nOn 26 Dec 2026, at 21.00, Portal Praktikum <n@portal.test> wrote:\r\n${QUOTED}`,
  "Outlook garis": `${kept}\n\n________________________________\nFrom: Portal Praktikum <n@portal.test>\nSent: Saturday`,
  "Outlook pesan asli": `${kept}\n-----Pesan Asli-----\nDari: Portal`,
  "Outlook header saja": `${kept}\n\nDari: Portal Praktikum <n@portal.test>\nDikirim: Sabtu`,
  "tanpa kutipan bertanda": `${kept}\n\n=== Balas di atas garis ini ===\nValidasi`,
  "tanda tangan": `${kept}\n-- \nBudi Santoso\nDosen`,
  "ponsel": `${kept}\n\nSent from my iPhone`,
  "ponsel Indonesia": `${kept}\n\nDikirim dari iPhone saya`,
};
for (const [name, raw] of Object.entries(cases)) assert.equal(stripReply(raw), kept, name);

// Catatan staf yang diawali "Pada"/"On" tidak boleh terpotong.
for (const note of ["NILAI: 70\nPada bagian 2 analisis kurang.\nPada 2026 ini sudah lebih baik.", "SETUJU\nOn the whole: bagus."]) {
  assert.equal(stripReply(`${note}\n\nPada Sab, 26 Des 2026 pukul 21.00 X <x@y.test> menulis:\n${QUOTED}`), note);
}

const portal = { requests: [], status: 200 };
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    portal.requests.push({ secret: req.headers["x-webhook-secret"], ...JSON.parse(raw) });
    const body = portal.status === 200 ? { success: true, data: { message: "Tersimpan." } } : { success: false, message: "Pengirim tidak dikenali." };
    res.writeHead(portal.status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const env = { PORTAL_WEBHOOK_URL: `http://127.0.0.1:${server.address().port}/api/webhooks/email`, EMAIL_WEBHOOK_SECRET: "rahasia-email" };

const PASS = "Authentication-Results: mx.cloudflare.net; dkim=pass; dmarc=pass header.from=kampus.test";
async function receive({ auth = [PASS], headers = [], body = `${kept}\n\n${QUOTED}`, webhookEnv = env } = {}) {
  const outcome = { rejected: null, replies: [] };
  const raw = [...auth, "From: Asprak <Asprak@kampus.test>", "Subject: Re: Validasi", ...headers, "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n");
  await worker.email(
    {
      from: "bounce@kampus.test",
      to: "validasi+7.abc@portal.test",
      raw: new TextEncoder().encode(raw),
      setReject: (reason) => (outcome.rejected = reason),
      reply: async (message) => outcome.replies.push(message),
    },
    webhookEnv
  );
  return outcome;
}

try {
  const ok = await receive();
  assert.equal(ok.rejected, null);
  assert.deepEqual(portal.requests, [{ secret: "rahasia-email", from: "Asprak@kampus.test", to: "validasi+7.abc@portal.test", text: kept }]);
  assert.deepEqual(ok.replies, [{ from: "validasi+7.abc@portal.test", subject: "Re: Validasi", text: "Tersimpan." }]);

  portal.requests.length = 0;
  for (const auth of [
    [],
    ["Authentication-Results: mx.cloudflare.net; dmarc=fail header.from=kampus.test", PASS],
    ["Authentication-Results: mx.penyerang.test; dmarc=pass"],
    ['Authentication-Results: mx.cloudflare.net; spf=pass smtp.mailfrom="x; dmarc=pass y"@jahat.test; dmarc=fail'],
  ]) {
    assert.match((await receive({ auth })).rejected, /DMARC/, auth[0]);
  }
  const autoReply = await receive({ headers: ["Auto-Submitted: auto-replied"] });
  assert.deepEqual(autoReply, { rejected: null, replies: [] }, "balasan otomatis dibuang tanpa dijawab");
  assert.equal(portal.requests.length, 0, "email tertolak tidak sampai ke portal");

  portal.status = 403;
  assert.equal((await receive()).rejected, "Pengirim tidak dikenali.");
  for (const status of [401, 500]) {
    portal.status = status;
    assert.match((await receive()).rejected, /kirim ulang/, `status ${status}`);
  }
  assert.match((await receive({ webhookEnv: { ...env, PORTAL_WEBHOOK_URL: "http://127.0.0.1:1" } })).rejected, /kirim ulang/);
  console.log("Email Worker tests passed.");
} finally {
  server.closeAllConnections();
  server.close();
}
