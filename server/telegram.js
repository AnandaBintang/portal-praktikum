/** Klien Telegram Bot API (webhook, tanpa polling). */
import { createHash } from "node:crypto";

/** Token deep link hanya disimpan sebagai hash. */
export const hashLinkToken = (token) => createHash("sha256").update(token).digest("hex");

export const telegramConfigured = () =>
  Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME && process.env.TELEGRAM_WEBHOOK_SECRET);

export async function callTelegram(method, payload = {}) {
  const base = process.env.TELEGRAM_API_URL || "https://api.telegram.org";
  // URL memuat token bot: jangan pernah dimasukkan ke pesan galat atau log.
  const res = await fetch(`${base}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) throw new Error(`Telegram ${method} menjawab ${res.status}: ${body?.description ?? ""}`);
  return body.result;
}
