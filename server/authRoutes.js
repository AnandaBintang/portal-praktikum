import express from "express";
import { asyncHandler as wrap } from "./http.js";
import { createLoginThrottle } from "./loginThrottle.js";
import { hashPassword, validateNewPassword, verifyPassword } from "./passwords.js";
import {
  clearSessionCookie,
  createSession,
  destroyOtherSessions,
  destroySession,
  loadSession,
  readSessionToken,
  setSessionCookie,
} from "./sessions.js";
import { findUserByUsername, getPasswordHash, setPassword } from "./userStore.js";

const router = express.Router();
const throttle = createLoginThrottle();
// Hash tiruan agar akun tak dikenal memakan waktu sama dengan password salah.
const dummyHash = hashPassword("tidak-pernah-dipakai");

router.post(
  "/login",
  wrap(async (req, res) => {
    const username = String(req.body?.username ?? "").trim().toLowerCase().slice(0, 128);
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const wait = throttle.attempt(username, req.ip);
    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));
      return res.status(429).json({
        success: false,
        message: "Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.",
      });
    }

    const found = username ? await findUserByUsername(username) : null;
    const valid = await verifyPassword(password, found ? found.passwordHash : await dummyHash);
    if (!found || !valid || !found.active) {
      return res.status(401).json({ success: false, message: "Kredensial login salah!" });
    }

    throttle.success(username, req.ip);
    setSessionCookie(res, await createSession(found.user.id));
    res.json({ success: true, user: found.user });
  })
);

router.get("/me", wrap(loadSession), (req, res) => res.json({ success: true, user: req.user }));

router.post(
  "/logout",
  wrap(async (req, res) => {
    // Logout selalu berhasil; token yang tidak dikenal cukup diabaikan.
    const token = readSessionToken(req);
    if (token) await destroySession(token);
    clearSessionCookie(res);
    res.json({ success: true });
  })
);

router.post(
  "/change-password",
  wrap(loadSession),
  wrap(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!(await verifyPassword(currentPassword, await getPasswordHash(req.user.id)))) {
      return res.status(400).json({ success: false, message: "Password saat ini salah." });
    }
    const problem = validateNewPassword(newPassword, currentPassword);
    if (problem) return res.status(400).json({ success: false, message: problem });

    await setPassword(req.user.id, newPassword);
    await destroyOtherSessions(req.user.id, req.sessionToken);
    res.json({ success: true, user: { ...req.user, mustChangePassword: false } });
  })
);

export default router;
