# Export Nilai Modul (PDF, XLSX, CSV) - Spec

**Status:** ready-for-agent

## Problem Statement

Pengelola (admin, asisten praktikum, dosen) membutuhkan daftar nilai per Modul untuk satu kelas dengan format tetap `No, NIM, Nama, Modul 1 … Modul X`. Rekap CSV yang ada memuat kolom status dan rata-rata, mencakup banyak kelas, dan hanya tersedia sebagai CSV, sehingga harus dirapikan manual sebelum diteruskan.

## Solution

Dashboard Monitoring mendapat tombol **Export** dengan pilihan PDF, XLSX, dan CSV. Berkas berisi nilai Modul kelas yang sedang dipilih, sesuai template. Bila ada laporan yang belum divalidasi, pengelola diberi tahu jumlahnya per Modul dan dapat membatalkan atau tetap mengekspor. Rekap CSV lama dan unduhan Nilai Onsite tetap ada tanpa perubahan.

## User Stories

1. Sebagai pengelola, saya ingin tombol Export di Dashboard Monitoring, agar bisa mengambil daftar nilai tanpa pindah halaman.
2. Sebagai pengelola, saya ingin memilih PDF, XLSX, atau CSV, agar format sesuai dengan kebutuhan penerima.
3. Sebagai pengelola, saya ingin berkas langsung terunduh, agar tidak perlu melalui dialog cetak browser.
4. Sebagai pengelola, saya ingin berkas hanya memuat kelas yang sedang dipilih, agar tidak tercampur dengan kelas lain.
5. Sebagai pengelola, saya ingin nama berkas memuat kelas dan tanggal, agar mudah membedakan hasil export.
6. Sebagai pengelola, saya ingin kolom `No, NIM, Nama` diikuti satu kolom per Modul, agar sesuai template.
7. Sebagai pengelola, saya ingin baris diurutkan menurut NIM dan diberi nomor urut, agar mudah dicocokkan dengan daftar kelas.
8. Sebagai pengelola, saya ingin semua mahasiswa kelas tercantum, termasuk yang belum pernah mengumpulkan, agar daftar lengkap.
9. Sebagai pengelola, saya ingin kolom Modul diurutkan menurut week dan hanya untuk tugas yang berlaku bagi kelas itu, agar tidak ada kolom asing.
10. Sebagai pengelola, saya ingin dua tugas pada week yang sama tampil sebagai `Modul 3 (1)` dan `Modul 3 (2)`, agar tidak ada nilai yang hilang atau tercampur.
11. Sebagai pengelola, saya ingin nilai akhir tampil untuk laporan yang sudah divalidasi.
12. Sebagai pengelola, saya ingin nilai draf tetap tampil untuk laporan yang belum divalidasi, agar daftar terisi walau validasi belum selesai.
13. Sebagai pengelola, saya ingin sel kosong untuk laporan yang belum punya nilai sama sekali, agar tidak dikira bernilai nol.
14. Sebagai pengelola, saya ingin nilai 0 untuk mahasiswa yang belum mengumpulkan setelah deadline lewat.
15. Sebagai pengelola, saya ingin sel kosong untuk tugas yang deadline-nya belum lewat dan belum dikumpulkan, agar tugas berjalan tidak terlihat bernilai nol.
16. Sebagai pengelola, saya ingin diperingatkan sebelum export bila ada laporan yang belum divalidasi, agar sadar bahwa berkas memuat nilai yang belum final.
17. Sebagai pengelola, saya ingin peringatan menyebut jumlahnya per Modul, agar tahu apa yang harus divalidasi.
18. Sebagai pengelola, saya ingin memilih **Batal** untuk memvalidasi dulu, atau **Tetap export**.
19. Sebagai pengelola, saya ingin export langsung berjalan tanpa dialog bila semua laporan sudah divalidasi.
20. Sebagai pengelola, saya ingin PDF memuat judul berisi mata kuliah, kelas, dan tanggal cetak, dalam A4 landscape, agar siap diteruskan.
21. Sebagai pengelola, saya ingin baris header tabel PDF berulang di setiap halaman, agar kelas besar tetap terbaca.
22. Sebagai pengelola, saya ingin XLSX dan CSV hanya berisi tabel, agar bisa langsung diolah.
23. Sebagai pengelola, saya ingin NIM di XLSX tersimpan sebagai teks, agar tidak berubah menjadi notasi ilmiah.
24. Sebagai pengelola, saya ingin nama mahasiswa yang berawalan karakter rumus tidak dieksekusi spreadsheet.
25. Sebagai pengelola, saya ingin pesan yang jelas bila export gagal, agar tahu bahwa berkas tidak terunduh.
26. Sebagai pengelola dengan sesi berakhir, saya ingin diarahkan ke login, bukan menerima berkas berisi galat.
27. Sebagai admin, saya ingin asprak hanya bisa mengekspor kelas yang diampunya.
28. Sebagai mahasiswa, saya ingin nilai saya tidak bisa diunduh oleh pihak tanpa akun pengelola.

## Implementation Decisions

- Satu endpoint baru khusus pengelola, `GET /api/rekap/modul?class=<kelas>&format=json|csv|xlsx|pdf`. Endpoint rekap lama tidak diubah.
- `class` wajib satu kelas; `ALL` atau kosong dijawab 400, begitu juga `format` yang tidak dikenal. Kelas di luar wewenang dijawab 403, sama seperti rekap lama. Prodi diturunkan dari kelas.
- `format=json` mengembalikan jumlah laporan belum divalidasi per Modul (termasuk yang belum punya nilai draf) untuk dialog peringatan.
- Tabel (kolom dan baris) disusun sekali di server; ketiga penulis format memakai tabel yang sama.
- Isi sel:

| Kondisi | Isi sel |
|---|---|
| Sudah divalidasi | nilai akhir |
| Belum divalidasi, ada nilai | nilai akhir bila terisi, kalau tidak nilai draf; tanpa penanda (sama dengan yang tampil di dashboard) |
| Belum divalidasi, tanpa nilai | kosong |
| Belum kumpul, deadline lewat | 0 |
| Belum kumpul, deadline belum lewat atau tidak ada | kosong |

- Penomoran `(1)`, `(2)` untuk week yang sama mengikuti urutan deadline, lalu judul.
- Nilai ditulis sebagai angka di XLSX.
- CSV memakai pelindung CSV injection yang sudah ada. Di XLSX, teks ditulis sebagai string, bukan rumus.
- Dua dependency baru dipasang dengan pnpm: `exceljs` (XLSX) dan `pdfkit` (PDF).
- Tanggal pada nama berkas (`Nilai_Modul_<kelas>_<tanggal>.<ekstensi>`) dan judul PDF memakai zona Asia/Jakarta.
- UI memakai dialog konfirmasi dan toast yang sudah ada, serta pola unduh lewat fetch seperti rekap lama. Peringatan berbunyi bahwa nilai yang belum divalidasi ikut diekspor atau dibiarkan kosong bila belum ada.
- Tidak ada perubahan skema database.

## Testing Decisions

- Test menguji perilaku yang terlihat: status HTTP, header, dan isi berkas. Bukan fungsi internal.
- Seam utama: HTTP API pada suite API yang sudah ada (server dan MySQL test asli). CSV dibaca sebagai teks, XLSX dibuka ulang, PDF diekstrak teksnya dengan `pdf-parse`.
- Kasus: setiap baris tabel isi sel; dua tugas pada week yang sama; tugas untuk kelas lain tidak menjadi kolom; urutan NIM; kelas tanpa tugas atau tanpa mahasiswa; 400 untuk `class`/`format` salah; 403 lintas kelas; akses tanpa sesi ditolak; nama berawalan `=`; jumlah belum divalidasi pada `format=json`.
- Seam kedua: script E2E browser (pola script `puppeteer-core` yang sudah ada) untuk tombol Export, dialog muncul saat ada yang belum divalidasi, **Batal** tidak mengunduh, **Tetap export** mengunduh, dan tanpa dialog bila semua sudah divalidasi.

## Out of Scope

- Mengubah atau menghapus rekap CSV lama dan Nilai Onsite.
- Nilai Asesmen Onsite di dalam export Modul.
- Export banyak kelas sekaligus.
- Kolom status, keterlambatan, atau rata-rata.
- Kolom tanda tangan atau kop institusi di PDF.

## Further Notes

- Risiko yang diterima: di dalam berkas, nilai draf AI tidak bisa dibedakan dari nilai resmi. Peringatan hanya dilihat pengekspor, bukan penerima berkas.
- Jumlah pada peringatan dapat berubah antara dialog dan unduhan bila ada pengumpulan baru.
