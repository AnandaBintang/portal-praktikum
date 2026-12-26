# 08: Pengerasan Runner Go dan terminal WebSocket

**What to build:** Eksekusi kode mahasiswa aman untuk produksi: mode tanpa sandbox ditolak saat production, sandbox punya batas proses, CPU, disk, dan memori, antrean build/run punya concurrency yang dikonfigurasi dengan pesan 'runner sibuk' yang jelas, dan ada rate limit per Percobaan. WebSocket terminal memverifikasi Origin, token Percobaan, dan membatasi ukuran pesan. Kegagalan tetap fail-closed (skor kode kosong) sesuai definisi Runner Go.

**Blocked by:** 07

**Status:** ready-for-agent

- [ ] Server production menolak start dengan mode `local` atau mode tak dikenal
- [ ] Program yang melakukan fork bomb, loop CPU, atau menulis disk besar dihentikan tanpa mengganggu proses lain (test sandbox terkondisi lingkungan)
- [ ] Run tanpa token Percobaan ditolak; melebihi rate limit mengembalikan 429
- [ ] WebSocket tanpa token, Origin salah, atau pesan terlalu besar ditolak
- [ ] Satu program lambat tidak memblokir semua mahasiswa saat concurrency >1
- [ ] Pemeriksaan awal melaporkan mode runner aktif
