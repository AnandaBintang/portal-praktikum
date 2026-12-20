# 01: Seam test API dan penanganan error terpusat

**What to build:** Hardening dimulai dari fondasi yang bisa diuji: aplikasi Express dapat diimpor tanpa membuka port, test memanggil endpoint lewat HTTP terhadap database MySQL test sekali pakai, dan semua kegagalan route kembali sebagai JSON tanpa mematikan proses. Skrip `start`/`server` menjalankan entry server yang benar, hanya ada satu lockfile (pnpm), dan hanya ada satu pemuat `.env`. Test pertama mereproduksi perilaku saat MySQL tidak tersedia (diduga proses crash atau request menggantung).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Test API berjalan lewat `pnpm test` bersama test logika murni yang sudah ada, dan semuanya lulus
- [ ] Test mereproduksi kegagalan MySQL pada satu route dan membuktikan respons JSON 5xx serta proses tetap hidup setelah perbaikan
- [ ] Error upload (format salah, terlalu besar) kembali sebagai JSON, bukan halaman HTML Express
- [ ] Setiap log error membawa request id
- [ ] `pnpm start` dan `pnpm server` menjalankan server nyata
- [ ] Hanya `pnpm-lock.yaml` yang tersisa; pemuat `.env` tunggal dipakai semua modul
