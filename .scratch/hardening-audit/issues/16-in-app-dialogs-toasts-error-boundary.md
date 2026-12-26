# 16: Dialog, toast, dan error boundary

**What to build:** Semua alert dan confirm bawaan browser (11 tempat, terutama dashboard onsite) diganti dialog konfirmasi yang menyebut target dan notifikasi dalam aplikasi. Error boundary di root dan per tampilan utama menampilkan layar cadangan dengan opsi muat ulang.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Tidak ada pemakaian `window.alert` atau `window.confirm` yang tersisa
- [ ] Aksi berbahaya (tutup, hapus, acak kode, reset Percobaan) menampilkan dialog yang menyebut nama targetnya
- [ ] Error render buatan menampilkan layar cadangan, bukan layar putih
- [ ] Diverifikasi lewat skrip visual untuk dashboard onsite dan dashboard tugas
