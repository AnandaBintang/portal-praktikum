/** Webhook Telegram: penautan akun, tombol, dan balasan atas pesan Draf Nilai. */
import express from "express";
import { getPool } from "./db.js";
import { asyncHandler as wrap } from "./http.js";
import { answerRequest, parseReply, REPLY_HELP } from "./replyCommands.js";
import { sameSecret } from "./security.js";
import { hashToken } from "./sessions.js";
import { callTelegram, telegramConfigured } from "./telegram.js";
import { findTelegramRequest, loadRequest } from "./validationRequests.js";

// Galat kirim balasan tidak boleh membuat Telegram mengulang update yang sudah diproses.
const tell = (method, payload) => callTelegram(method, payload).catch((err) => console.warn(err.message));
const say = (chatId, text, extra) => tell("sendMessage", { chat_id: chatId, text, ...extra });

async function link(chatId, token) {
  const pool = getPool();
  const [[current]] = await pool.query("SELECT 1 AS linked FROM users WHERE telegram_chat_id = ?", [chatId]);
  const hash = token ? hashToken(token) : "";
  const [[pending]] = await pool.query(
    "SELECT user_id FROM channel_links WHERE kind = 'telegram' AND secret_hash = ? AND expires_at > UTC_TIMESTAMP()",
    [hash]
  );
  if (!pending) {
    if (current) return say(chatId, "Akun Telegram ini sudah terhubung.");
    return say(
      chatId,
      token ? "Tautan sudah tidak berlaku. Buat yang baru dari dashboard portal." : "Buka dashboard portal, pilih Notifikasi, lalu Hubungkan ke Telegram."
    );
  }
  // Penghapusan menentukan pemenang: token hanya bisa dipakai sekali walau update datang bersamaan.
  const [claimed] = await pool.execute("DELETE FROM channel_links WHERE kind = 'telegram' AND secret_hash = ?", [hash]);
  if (!claimed.affectedRows) return;
  try {
    await pool.execute("UPDATE users SET telegram_chat_id = ?, notify_telegram = 1 WHERE id = ? AND is_active = 1", [chatId, pending.user_id]);
  } catch (err) {
    if (err?.code !== "ER_DUP_ENTRY") throw err;
    return say(chatId, "Akun Telegram ini sudah terhubung ke akun portal lain.");
  }
  return say(chatId, "Akun portal terhubung. Draf Nilai akan dikirim ke sini.");
}

async function onMessage({ chat, text = "", message_id, reply_to_message }) {
  if (chat?.type !== "private") return;
  const chatId = String(chat.id);
  const start = /^\/start(?:\s+(\S+))?$/.exec(text.trim());
  if (start) return link(chatId, start[1]);

  const found = reply_to_message && (await findTelegramRequest(chatId, reply_to_message.message_id));
  if (!found) return say(chatId, "Balas (reply) pesan Draf Nilai yang masih berlaku, atau pakai tombolnya.");
  const command = parseReply(text);
  const answer = command ? (await answerRequest(found, command, "telegram")).message : REPLY_HELP;
  return say(chatId, answer, { reply_parameters: { message_id } });
}

async function onButton({ id, from, message, data }) {
  const toast = (text) => tell("answerCallbackQuery", { callback_query_id: id, text });
  const [, action, requestId] = /^(ok|edit):(\d{1,20})$/.exec(data ?? "") ?? [];
  if (!action || message?.chat?.type !== "private" || from?.id !== message.chat.id) return toast("Tidak diizinkan.");
  const chatId = String(from.id);
  const found = await loadRequest(requestId);
  if (found?.staff.telegramChatId !== chatId) return toast("Anda tidak berwenang atas Laporan ini.");

  if (action === "edit") {
    const prompt = await callTelegram("sendMessage", {
      chat_id: chatId,
      text: `Balas pesan ini untuk ${found.submission.studentName}:\nNILAI: <0-100>\ncatatan (opsional)`,
      reply_markup: { force_reply: true },
    });
    await getPool().execute("UPDATE validation_requests SET telegram_chat_id = ?, telegram_prompt_id = ? WHERE id = ?", [chatId, prompt.message_id, requestId]);
    return toast();
  }

  const outcome = await answerRequest(found, {}, "telegram");
  await toast(outcome.ok ? "Nilai divalidasi." : "Tidak diproses.");
  if (!outcome.ok) await tell("editMessageReplyMarkup", { chat_id: chatId, message_id: message.message_id });
  return say(chatId, outcome.message, { reply_parameters: { message_id: message.message_id } });
}

const router = express.Router();

router.post(
  "/",
  wrap(async (req, res) => {
    if (!telegramConfigured() || !sameSecret(req.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
      return res.status(401).json({ success: false, message: "Tidak diizinkan." });
    }
    const { message, callback_query: button } = req.body || {};
    if (button) await onButton(button);
    else if (message) await onMessage(message);
    res.json({ success: true });
  })
);

export default router;
