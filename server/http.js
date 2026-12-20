/**
 * Infrastruktur HTTP bersama: request id, wrapper route async, dan
 * penanganan error terpusat (selalu JSON).
 */
import { randomUUID } from "node:crypto";

export function requestId(req, res, next) {
  req.id = randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
}

/**
 * Express 4 tidak menangkap penolakan promise dari handler async.
 * Bungkus semua handler fungsi pada app.get/post/put/delete agar error
 * diteruskan ke error middleware, termasuk route yang ditambahkan nanti.
 */
export const asyncHandler = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    next(err);
  }
};

export function wrapAsyncRoutes(app) {
  // Fungsi dibungkus, array (path atau daftar middleware) ditelusuri.
  const wrapArg = (a) =>
    typeof a === "function" ? asyncHandler(a) : Array.isArray(a) ? a.map(wrapArg) : a;
  for (const method of ["get", "post", "put", "delete"]) {
    const original = app[method].bind(app);
    app[method] = (...args) => {
      // app.get(setting) satu argumen adalah pembaca setting, bukan route.
      if (method === "get" && args.length === 1) return original(...args);
      return original(...args.map(wrapArg));
    };
  }
}

function statusOf(err) {
  if (err.status || err.statusCode) return err.status || err.statusCode;
  if (err.name === "MulterError") return err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
  return 500;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = statusOf(err);
  if (status >= 500) {
    console.error(`[${req.id}] ${req.method} ${req.originalUrl} ->`, err);
  }
  res.status(status).json({
    success: false,
    message: status >= 500 ? "Terjadi kesalahan pada server." : err.message,
    requestId: req.id,
  });
}
