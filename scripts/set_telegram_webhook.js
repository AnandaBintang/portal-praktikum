/**
 * Daftarkan webhook bot Telegram ke portal ini: `pnpm telegram:webhook`.
 * Sengaja tidak otomatis saat server start: satu bot hanya punya satu webhook, jadi
 * server pengembangan tidak boleh merebut milik produksi.
 */
import "../server/env.js";
import { callTelegram, telegramConfigured } from "../server/telegram.js";

const origin = String(process.env.PORTAL_ORIGIN || "").replace(/\/+$/, "");
if (!telegramConfigured() || !origin.startsWith("https://")) {
  console.error("Isi TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET, dan PORTAL_ORIGIN (https) di .env.");
  process.exit(1);
}
const url = `${origin}/api/webhooks/telegram`;
await callTelegram("setWebhook", { url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
console.log(`Webhook Telegram terdaftar: ${url}`);
