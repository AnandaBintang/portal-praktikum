# 12: Migrasi berversi dan backup terjadwal

**What to build:** Perubahan skema dijalankan oleh runner migrasi dengan tabel versi sehingga setiap server dapat diperiksa keadaannya. Backup database dan folder unggahan berjalan terjadwal dengan langkah restore terdokumentasi, dan template env menyarankan user database dengan hak minimum.

**Blocked by:** 11

**Status:** ready-for-agent

- [ ] Runner migrasi menerapkan migrasi yang belum terpasang dan tidak mengulang yang sudah
- [ ] Status versi skema dapat dilihat dari satu perintah
- [ ] Backup menghasilkan arsip DB dan uploads; prosedur restore diuji sekali pada database kosong
- [ ] Template env tidak lagi menyarankan root
- [ ] Dokumentasi singkat operasi ada di repo
