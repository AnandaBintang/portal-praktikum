/**
 * CORS dan header keamanan.
 *
 * Frontend dilayani server yang sama (same-origin), jadi CORS tertutup secara
 * default; CORS_ORIGINS (dipisah koma) hanya untuk frontend yang dihosting di origin lain.
 * CSP dibangun hanya dari konfigurasi, tidak pernah dari header request (Host bisa dipalsukan).
 * ponytail: CSP statis tanpa nonce; 'unsafe-inline' hanya untuk style (CodeMirror dan
 * atribut style React). Ketatkan dengan nonce bila CodeMirror tak lagi menyuntik style.
 */
import { timingSafeEqual } from "node:crypto";
import cors from "cors";

/** Bandingkan rahasia webhook tanpa membocorkan lewat waktu; rahasia kosong tidak pernah cocok. */
export function sameSecret(given, expected) {
  const a = Buffer.from(String(given ?? ""));
  const b = Buffer.from(String(expected ?? ""));
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export function corsMiddleware() {
  const allowed = String(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return cors({ origin: allowed, credentials: true });
}

const STATIC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

// WebSocket terminal onsite berada di origin yang sama. Browser modern memasukkannya ke
// 'self'; PORTAL_ORIGIN (mis. https://portal.contoh.ac.id) menambah ws(s):// eksplisit
// untuk browser lama yang belum melakukannya.
const portalOrigin = () => {
  if (!process.env.PORTAL_ORIGIN) return "";
  const { protocol, host } = new URL(process.env.PORTAL_ORIGIN);
  return ` ${protocol === "https:" ? "wss" : "ws"}://${host}`;
};

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  `connect-src 'self'${portalOrigin()}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function securityHeaders(req, res, next) {
  for (const [name, value] of Object.entries(STATIC_HEADERS)) res.setHeader(name, value);

  res.setHeader("Content-Security-Policy", csp);

  // req.secure mengikuti X-Forwarded-Proto bila TRUST_PROXY diatur. Jangan kirim lewat HTTP polos.
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
}
