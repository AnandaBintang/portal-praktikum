# 22: Kelas, prodi, dan semester dapat dikonfigurasi

**What to build:** Daftar kelas per prodi, nama prodi, dan semester aktif disimpan sebagai pengaturan yang dapat diubah Admin, menggantikan konstanta yang tersebar di server dan frontend, termasuk kelas bawaan saat menambah mahasiswa.

**Blocked by:** 10

**Status:** ready-for-agent

- [ ] Tidak ada kode kelas atau pemetaan prodi yang di-hardcode di server maupun frontend
- [ ] Menambah kelas baru lewat pengaturan langsung muncul di form, filter, hitungan peserta, dan rekap
- [ ] Data yang sudah ada tetap terbaca sama setelah migrasi
- [ ] Test API untuk perhitungan peserta tugas dan rekap dengan kelas baru
