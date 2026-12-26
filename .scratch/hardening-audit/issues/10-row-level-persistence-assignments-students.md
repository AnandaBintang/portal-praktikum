# 10: Persistensi per baris untuk tugas dan mahasiswa serta ID dan aturan hapus

**What to build:** Operasi tugas dan mahasiswa memakai insert/update transaksional pada baris yang berubah, bukan menulis ulang seluruh tabel. ID tugas tidak bertabrakan setelah penghapusan. Menghapus tugas atau mahasiswa yang masih punya submission memberi hasil yang jujur: diblokir dengan 409 yang jelas, atau arsip/cascade eksplisit oleh Admin; respons selalu sesuai dengan keadaan tersimpan.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Dua tugas dibuat setelah salah satu dihapus selalu mendapat ID unik
- [ ] Delete tugas/mahasiswa yang direferensikan tidak pernah mengembalikan sukses sementara data tetap muncul
- [ ] Kegagalan di tengah operasi tidak meninggalkan perubahan separuh (transaksi)
- [ ] Test API mereproduksi dua bug awal (ID tabrakan, delete yatim) lalu membuktikan perbaikannya
- [ ] Data lama tetap terbaca; ID lama tetap valid
