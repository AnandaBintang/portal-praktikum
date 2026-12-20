# 05: Identitas mahasiswa dengan PIN

**What to build:** Mahasiswa membuktikan identitas dengan NIM dan PIN saat mengumpulkan laporan dan saat membuka halaman Cek. Pengelola membuat PIN massal (ditampilkan sekali) dan mereset PIN per mahasiswa; mahasiswa dapat mengganti PIN sendiri. Dropdown roster publik pada form pengumpulan diganti input NIM terverifikasi, dan percobaan beruntun di-throttle.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] PIN tersimpan sebagai hash; pengelola dapat generate massal dan reset dari layar mahasiswa
- [ ] Submit laporan tanpa PIN benar ditolak; Cek tanpa PIN benar tidak menampilkan nilai
- [ ] Percobaan berulang dibatasi (throttle) sehingga NIM/PIN tidak bisa dienumerasi
- [ ] Form mahasiswa tidak lagi memuat daftar seluruh mahasiswa
- [ ] Mahasiswa dapat mengganti PIN; test API mencakup alur lengkap
