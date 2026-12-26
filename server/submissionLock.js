/**
 * Antrean tunggal untuk baca-ubah-tulis baris submissions: route pengelola, pengumpulan, dan
 * worker penilaian tidak boleh menimpa hasil satu sama lain dengan snapshot lama.
 * ponytail: kunci per proses; banyak instance butuh SELECT ... FOR UPDATE.
 */
let tail = Promise.resolve();

export function withSubmissionLock(task) {
  const result = tail.then(task);
  tail = result.catch(() => {});
  return result;
}

/** Jalankan seluruh handler route di dalam kunci. */
export const exclusive = (handler) => (req, res, next) => withSubmissionLock(() => handler(req, res, next));
