/**
 * Pembatas percobaan login (jendela bergulir) per akun dan per IP.
 * Percobaan dicatat SEBELUM password diverifikasi, jadi request paralel tidak
 * bisa melewati batas; login sukses menghapusnya lagi.
 * Disimpan di memori proses.
 * ponytail: satu proses saja; pindah ke tabel bila server dijalankan multi-instance.
 */
const MAX_PER_ACCOUNT = 5;
const MAX_PER_IP = 30;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEY_LENGTH = 64; // username panjang tidak boleh membesarkan memori

export function createLoginThrottle() {
  const attempts = new Map(); // kunci -> timestamp percobaan dalam jendela
  let lastSweep = 0;

  const recent = (key) => {
    const cutoff = Date.now() - WINDOW_MS;
    const list = (attempts.get(key) || []).filter((t) => t > cutoff);
    if (list.length > 0) attempts.set(key, list);
    else attempts.delete(key);
    return list;
  };
  const retryAfter = (key, max) => {
    const list = recent(key);
    return list.length >= max ? Math.ceil((list[0] + WINDOW_MS - Date.now()) / 1000) : 0;
  };
  const push = (key) => attempts.set(key, [...recent(key), Date.now()]);
  const keys = (username, ip) => [`acct:${username.slice(0, MAX_KEY_LENGTH)}`, `ip:${ip}`];

  return {
    /**
     * Detik tunggu bila diblokir; 0 bila percobaan ini diizinkan (dan langsung dicatat).
     * Kunci akun tidak peduli akun itu ada.
     */
    attempt(username, ip) {
      const [acct, ipKey] = keys(username, ip);
      const wait = Math.max(retryAfter(acct, MAX_PER_ACCOUNT), retryAfter(ipKey, MAX_PER_IP));
      if (wait > 0) return wait;
      if (Date.now() - lastSweep > WINDOW_MS) {
        lastSweep = Date.now();
        for (const key of [...attempts.keys()]) recent(key);
      }
      push(acct);
      push(ipKey);
      return 0;
    },
    /** Login berhasil: percobaan ini tidak dihitung sebagai kegagalan. */
    success(username, ip) {
      const [acct, ipKey] = keys(username, ip);
      attempts.delete(acct);
      const list = recent(ipKey);
      list.pop();
      if (list.length > 0) attempts.set(ipKey, list);
      else attempts.delete(ipKey);
    },
  };
}
