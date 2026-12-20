/**
 * Token Percobaan Asesmen Onsite: diterbitkan saat join, hanya hash SHA-256 yang disimpan.
 * Dipakai route HTTP dan terminal WebSocket.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import * as store from "./onsiteStore.js";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

/** Token baru menggantikan yang lama (join ulang menggugurkan sesi sebelumnya). */
export async function issueAttemptToken(attemptId) {
  const token = randomBytes(32).toString("base64url");
  await store.setAttemptTokenHash(attemptId, hashToken(token));
  return token;
}

export async function verifyAttemptToken(attemptId, token) {
  if (typeof token !== "string" || !token) return false;
  const expected = await store.getAttemptTokenHash(String(attemptId || ""));
  if (!expected) return false;
  return timingSafeEqual(Buffer.from(hashToken(token)), Buffer.from(expected));
}
