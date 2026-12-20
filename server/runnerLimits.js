/**
 * Pembatas runner Go: antrean dengan concurrency, rate limit per Percobaan, dan pembaca env angka.
 * Disimpan di memori proses (ponytail: satu proses; pindah ke antrean eksternal bila multi-instance).
 */
export class RunnerBusyError extends Error {
  constructor(message = "Runner sedang sibuk. Coba lagi sebentar.") {
    super(message);
    this.name = "RunnerBusyError";
    this.code = "RUNNER_BUSY";
  }
}

export function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Hingga `concurrency` tugas berjalan bersamaan; sisanya antre, dan antrean penuh ditolak (RunnerBusyError). */
export function createRunLimiter({ concurrency = 1, maxQueue = 20 } = {}) {
  let active = 0;
  const waiting = [];
  const drain = () => {
    while (active < concurrency && waiting.length > 0) {
      const { task, resolve, reject } = waiting.shift();
      active += 1;
      // Slot dibebaskan sebelum pemanggil dibangunkan agar tugas berikutnya melihat kapasitas yang benar.
      const settle = (done, value) => {
        active -= 1;
        done(value);
        drain();
      };
      Promise.resolve()
        .then(task)
        .then((value) => settle(resolve, value), (err) => settle(reject, err));
    }
  };
  return {
    run(task) {
      return new Promise((resolve, reject) => {
        if (active >= concurrency && waiting.length >= maxQueue) {
          reject(new RunnerBusyError());
          return;
        }
        waiting.push({ task, resolve, reject });
        drain();
      });
    },
  };
}

/** Jendela bergulir per kunci; hit() mengembalikan detik tunggu, 0 bila diizinkan (dan langsung dicatat). */
export function createAttemptRateLimiter({ max, windowMs }) {
  const hits = new Map();
  return {
    hit(key) {
      const now = Date.now();
      const recent = (hits.get(key) || []).filter((t) => t > now - windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 5000) {
        for (const [k, list] of hits) if (list[list.length - 1] <= now - windowMs) hits.delete(k);
      }
      return 0;
    },
  };
}

/** Eksekusi kode (run HTTP dan terminal WebSocket) per Percobaan: 20 per menit secara bawaan. */
export const attemptRunRate = createAttemptRateLimiter({
  max: numberEnv("ONSITE_RUN_RATE_PER_MIN", 20),
  windowMs: 60_000,
});
