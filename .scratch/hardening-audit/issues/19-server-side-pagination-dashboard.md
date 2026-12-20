# 19: Paginasi dan filter di sisi server untuk dashboard

**What to build:** Dashboard tidak lagi memuat seluruh mahasiswa dan submission sekaligus; tabel dimuat per halaman dengan filter, pencarian, dan urutan diproses server dan tunduk pada scope kelas.

**Blocked by:** 11

**Status:** ready-for-agent

- [ ] Endpoint daftar menerima halaman, ukuran, filter kelas/tugas/status, pencarian
- [ ] Dashboard tetap menampilkan ringkasan (jumlah terkumpul/terkoreksi) yang benar
- [ ] Waktu muat awal dashboard tidak membesar linear dengan total submission (diukur pada data uji besar)
- [ ] Test API mencakup batas halaman dan scope kelas
