# Spesifikasi Teknis: Portal Praktikum Alpro 1 (Golang) & Auto-Grading AI

## Problem Statement
Asisten praktikum (Asprak) dan Dosen mata kuliah Algoritma dan Pemrograman 1 (Golang) menghadapi kesulitan dalam memantau pengumpulan tugas mandiri mingguan mahasiswa, melacak keterlambatan deadline, dan mengoreksi laporan praktikum PDF secara cepat dan konsisten. Di sisi lain, mahasiswa membutuhkan platform sederhana tanpa login rumit untuk mengakses soal dan mengunggah laporan praktikum mingguan secara tepat waktu.

## Solution
Membangun web portal manajemen praktikum terpadu dengan arsitektur dua gerbang:
1. Portal Mahasiswa (Akses Publik): Mahasiswa memilih tugas mingguan aktif, mencari nama/NIM melalui dropdown pencarian, melihat rincian soal/mengunduh lampiran soal, dan mengunggah laporan praktikum berformat PDF dengan konfirmasi instan.
2. Portal Asprak & Dosen (Autentikasi Terproteksi): Dashboard untuk mengelola master mahasiswa/kelas, membuat dan memperbarui tugas mingguan serta berkas lampirannya, memantau matriks status pengumpulan (sudah kumpul, belum kumpul, terlambat), mengekstrak teks PDF laporan, menjalankan evaluasi otomatis (Auto-Grading) berbasis AI lokal 9Router dengan rubrik terstandarisasi, meninjau/mengubah (override) nilai rekomendasi, serta mengunduh rekapitulasi nilai mahasiswa ke format CSV.

## User Stories
1. Sebagai mahasiswa, saya ingin memilih nama saya dari dropdown yang dapat dicari berdasarkan NIM atau nama, agar proses pengumpulan tugas cepat dan tidak memerlukan registrasi akun.
2. Sebagai mahasiswa, saya ingin melihat deskripsi soal tugas mandiri mingguan dan mengunduh berkas soal (PDF/gambar), agar saya tahu instruksi tugas yang harus dikerjakan.
3. Sebagai mahasiswa, saya ingin melihat tenggat waktu (due date) pengumpulan dengan jelas, agar saya tidak mengumpulkan tugas terlambat.
4. Sebagai mahasiswa, saya ingin mengunggah berkas laporan praktikum PDF dan menerima bukti pengumpulan sukses, tanpa perlu mengetahui adanya proses penilaian otomatis di latar belakang.
5. Sebagai asprak/dosen, saya ingin login menggunakan kredensial akun pengelola, agar data nilai dan berkas tugas terlindungi dari akses publik.
6. Sebagai asprak/dosen, saya ingin membuat tugas mingguan baru lengkap dengan judul, deskripsi soal, lampiran berkas, dan batas waktu pengumpulan, agar mahasiswa dapat melihat instruksi tugas pekan tersebut.
7. Sebagai asprak/dosen, saya ingin memantau daftar mahasiswa yang sudah dan belum mengumpulkan tugas per modul, agar pemantauan kehadiran dan disiplin tugas berjalan transparan.
8. Sebagai asprak/dosen, saya ingin sistem mengekstrak konten teks dari laporan PDF mahasiswa dan mengevaluasinya via AI 9Router, agar didapatkan rekomendasi nilai dan catatan perbaikan secara instan.
9. Sebagai asprak/dosen, saya ingin hasil penilaian AI mematuhi rubrik (minimum 80 untuk kode tanpa penjelasan, 100 untuk penjelasan lengkap dan mudah dipahami, penalti -5 poin per hari keterlambatan, batas bawah nilai 60), agar penilaian objektif dan konsisten.
10. Sebagai asprak/dosen, saya ingin dapat meninjau, menyunting (override), dan mengonfirmasi skor akhir serta catatan evaluasi mahasiswa, agar kontrol akademik tetap berada pada asisten praktikum.
11. Sebagai asprak/dosen, saya ingin mengelola master data mahasiswa (tambah, edit, hapus, dan impor CSV), agar daftar peserta praktikum selalu mutakhir.
12. Sebagai asprak/dosen, saya ingin mengekspor seluruh rekapitulasi nilai tugas praktikum ke format file CSV, agar mudah diolah untuk nilai akhir semester.

## Implementation Decisions
- Arsitektur: Fullstack Node.js + Express.js yang menyajikan API RESTful terstruktur sekaligus melayani antarmuka frontend SPA React (Vite) + Tailwind CSS pada satu port tunggal (5230).
- Penyimpanan Data: Persistent JSON Database Engine dengan write-locking aman pada direktori `data/`, menyimpan master mahasiswa, tugas mingguan, pengumpulan laporan, dan log auto-grading.
- Manajemen Berkas: Unggahan berkas tugas (soal dari dosen dan laporan dari mahasiswa) ditangani oleh `multer` dan disimpan dalam direktori `uploads/` terisolasi dengan penamaan berbasis timestamp dan ID unik.
- Ekstraksi PDF: Memanfaatkan pustaka `pdf-parse` pada backend Node.js untuk mengekstrak teks kode Golang dan narasi dari laporan PDF mahasiswa secara andal tanpa dependensi biner eksternal.
- Mesin Auto-Grading: Terhubung ke endpoint AI lokal 9Router (`http://127.0.0.1:20128/v1/chat/completions`) menggunakan model `assistant-default` dengan otentikasi token lokal, menghasilkan keluaran JSON terstruktur berupa skor dan catatan evaluasi.
- Desain Antarmuka: Mengikuti panduan Anti-Slop Frontend dengan palet profesional industrial-slate, tipografi hierarkis, tanpa emoji, dan tata letak responsif untuk desktop dan mobile.

## Testing Decisions
- Pengujian Unit & Integrasi: Menguji endpoint API untuk pengunggahan berkas, pemrosesan ekstraksi PDF, kalkulasi penalti keterlambatan, dan pemanggilan antarmuka AI.
- Pengujian Eksternal: Menguji perilaku aplikasi end-to-end melalui simulasi peramban nyata (headless browser) untuk alur pengumpulan mahasiswa, alur login asprak, modifikasi nilai, dan ekspor berkas.

## Out of Scope
- Pengujian langsung kompilasi biner kode Golang di dalam sandbox container (penilaian fokus pada evaluasi kelengkapan laporan PDF dan analisis kode di dalamnya).
- Integrasi ke learning management system (LMS) eksternal seperti Moodle atau Google Classroom.

## Further Notes
- Penalti keterlambatan dihitung otomatis berdasarkan selisih hari antara waktu unggah laporan mahasiswa dan waktu batas deadline tugas. Nilai hasil penalti tidak boleh berada di bawah nilai ambang 60.
