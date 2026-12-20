# 17: UX halaman ujian mahasiswa

**What to build:** Mahasiswa yang mengerjakan Asesmen Onsite atau Take-home selalu melihat tombol Jalankan, input STDIN, dan output di dekat editor pada ukuran layar umum; status autosave dan koneksi terlihat jelas; ada peringatan sebelum menutup tab; keluar dari layar penuh memberi umpan balik bahwa itu dicatat sebagai Event Integritas; jam disinkronkan ulang dengan server setelah koneksi pulih; dan bahasa yang bisa dijalankan dijelaskan.

**Blocked by:** 07, 16

**Status:** ready-for-agent

- [ ] Pada viewport laptop umum, Jalankan dan STDIN tidak butuh scroll
- [ ] Kegagalan autosave menampilkan peringatan terlihat dan menyimpan ulang saat koneksi pulih
- [ ] Menutup atau memuat ulang tab saat Percobaan aktif memicu peringatan
- [ ] Timer mengoreksi diri setelah koneksi terputus lalu pulih
- [ ] Soal non-Go menjelaskan mengapa tidak ada tombol Jalankan
- [ ] Diverifikasi lewat skrip visual desktop dan layar sempit
