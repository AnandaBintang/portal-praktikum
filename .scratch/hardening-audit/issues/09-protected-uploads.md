# 09: File laporan dan soal terlindungi

**What to build:** Laporan dan lampiran soal hanya dapat diunduh lewat route berotorisasi: mahasiswa hanya laporannya sendiri, pengelola sesuai kelas, lampiran soal untuk mahasiswa kelas target. Mount statis publik dihapus, nama berkas dibuat dari sumber acak aman, tipe berkas diverifikasi lewat signature, dan berkas lama dihapus saat pengumpulan ulang.

**Blocked by:** 03, 05

**Status:** ready-for-agent

- [ ] Akses ke jalur berkas tanpa otorisasi mengembalikan 401/403; tidak ada lagi mount statis `/uploads` publik
- [ ] Nama berkas baru tidak dapat ditebak
- [ ] Berkas yang ekstensinya PDF/ZIP tetapi isinya bukan ditolak
- [ ] Resubmit menghapus berkas lama setelah record baru tersimpan
- [ ] Tautan unduhan di dashboard dan halaman Cek tetap berfungsi dengan sesi/PIN
