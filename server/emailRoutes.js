/** Webhook balasan email dari Cloudflare Email Worker. */
import express from "express";
import { asyncHandler as wrap } from "./http.js";
import { answerRequest, parseReply, REPLY_HELP } from "./replyCommands.js";
import { sameSecret } from "./security.js";
import { loadRequest, requestIdFromToken } from "./validationRequests.js";

const router = express.Router();
const fail = (res, status, message) => res.status(status).json({ success: false, message });

router.post(
  "/",
  wrap(async (req, res) => {
    if (!sameSecret(req.get("x-webhook-secret"), process.env.EMAIL_WEBHOOK_SECRET)) return fail(res, 401, "Tidak diizinkan.");
    const { from, to, text } = req.body || {};
    // Token di alamat tujuan memilih permintaannya; pengirim harus email terverifikasi pemilik permintaan.
    const id = requestIdFromToken(/\+([^@+]+)@/.exec(String(to))?.[1]);
    const found = id && (await loadRequest(id));
    if (!found || found.staff.verifiedEmail?.toLowerCase() !== String(from).trim().toLowerCase()) {
      return fail(res, 403, "Balasan tidak dapat diproses: balas pesan Portal Praktikum dari alamat email Anda yang terverifikasi.");
    }
    const command = parseReply(text);
    const message = command ? (await answerRequest(found, command, "email")).message : REPLY_HELP;
    res.json({ success: true, data: { message } });
  })
);

export default router;
