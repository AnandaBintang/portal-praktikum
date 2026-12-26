/**
 * Cloudflare Email Worker: balasan pengelola -> webhook portal -> jawaban ke pengirim.
 * Keputusan wewenang ada di portal; Worker hanya memastikan pengirim asli dan membersihkan kutipan.
 */
import PostalMime from "postal-mime";
import { stripReply } from "./reply.js";

const RETRY_LATER = "Portal sedang bermasalah. Balasan belum diproses, kirim ulang nanti.";

export default {
  async email(message, env) {
    const mail = await PostalMime.parse(message.raw);
    // Header berurutan; yang pertama ditambahkan Cloudflare, sisanya bisa dibuat pengirim.
    const header = (key) => mail.headers.find((h) => h.key === key)?.value ?? "";

    // Balasan otomatis (cuti, mailer-daemon) dibuang tanpa dijawab agar tidak berputar.
    if (!["", "no"].includes(header("auto-submitted").trim().toLowerCase())) return;

    const [server, ...results] = header("authentication-results").split(";").map((part) => part.trim());
    const dmarc = results.filter((part) => part.startsWith("dmarc="));
    if (server !== "mx.cloudflare.net" || !dmarc.length || !dmarc.every((part) => /^dmarc=pass\b/.test(part))) {
      return message.setReject("Pengirim tidak lolos pemeriksaan DMARC.");
    }

    let response;
    try {
      response = await fetch(env.PORTAL_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Webhook-Secret": env.EMAIL_WEBHOOK_SECRET },
        body: JSON.stringify({ from: mail.from?.address, to: message.to, text: stripReply(mail.text) }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      console.error("Portal tidak terhubung:", err.message);
      return message.setReject(RETRY_LATER);
    }
    const body = await response.json().catch(() => null);
    if (response.status === 403) return message.setReject(body?.message || "Balasan ditolak portal.");
    if (!response.ok || !body?.success) {
      console.error("Webhook portal menjawab", response.status);
      return message.setReject(RETRY_LATER);
    }

    // Validasi sudah tersimpan; gagal mengirim konfirmasi tidak boleh membuat email ditolak.
    await message
      .reply({ from: message.to, subject: `Re: ${mail.subject ?? "Validasi"}`.replace(/^(Re:\s*)+/i, "Re: "), text: body.data.message })
      .catch((err) => console.error("Konfirmasi gagal dikirim:", err.message));
  },
};
