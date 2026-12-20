# 18: Aksesibilitas, router, dan sanitizer teruji

**What to build:** Modal memiliki focus trap, menutup dengan Escape, dan mengembalikan fokus; tab, badge status, dan field memiliki peran dan label di luar warna; navigasi memakai router sungguhan sehingga tombol back/forward dan tautan langsung bekerja; HTML kaya soal disanitasi dengan library terpelihara; layout sempit diverifikasi.

**Blocked by:** 16

**Status:** ready-for-agent

- [ ] Setiap modal dapat dioperasikan penuh dengan keyboard
- [ ] Pemeriksaan otomatis aksesibilitas pada halaman utama tanpa pelanggaran serius
- [ ] Tautan langsung ke tampilan onsite, dashboard, dan Cek berfungsi dan back/forward konsisten
- [ ] Sanitizer buatan sendiri diganti library; payload XSS umum dinetralkan (unit test)
- [ ] Skrip visual layar sempit lulus
