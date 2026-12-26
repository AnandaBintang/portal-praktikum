# 11: Persistensi per baris untuk submission, nilai, dan Quiz Bonus; hentikan tulis JSON

**What to build:** Penyimpanan submission, penilaian, tandai tepat waktu, dan Quiz Bonus memakai update per baris dalam transaksi sehingga dua pengelola yang menyimpan bersamaan tidak saling menimpa. MySQL menjadi satu-satunya sumber; berkas JSON tidak lagi ditulis, dan skrip migrasi/validasi lama tetap dapat berjalan dari arsip.

**Blocked by:** 06, 10

**Status:** ready-for-agent

- [ ] Dua penyimpanan nilai paralel pada submission berbeda keduanya bertahan (test konkurensi API)
- [ ] Propagasi nilai kelompok dan penerapan ulang bonus quiz tetap benar
- [ ] Tidak ada penulisan ke berkas JSON saat runtime
- [ ] Waktu simpan nilai tidak lagi bergantung pada jumlah total submission
- [ ] Skrip migrasi dan validasi lama masih berjalan
