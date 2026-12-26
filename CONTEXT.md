# Portal Praktikum

Portal praktikum untuk tugas pekanan dan asesmen onsite mahasiswa, dengan pengelolaan oleh admin, asisten praktikum, dan dosen.

## Language

**Modul**:
Sebutan untuk satu tugas pekanan dalam rekap nilai, dinomori menurut week-nya. Satu week dengan lebih dari satu tugas menghasilkan beberapa Modul bernomor sama, masing-masing dengan nilainya sendiri.
_Avoid_: Week sebagai judul kolom nilai, Asesmen Onsite

**Laporan**:
Berkas yang dikumpulkan mahasiswa atau kelompok untuk satu tugas pekanan. Pengumpulan ulang menggantikan Laporan sebelumnya.
_Avoid_: Percobaan, jawaban

**Draf Nilai**:
Usulan nilai dan feedback dari sistem untuk satu Laporan, sudah termasuk potongan keterlambatan. Bukan nilai resmi dan tidak terlihat oleh mahasiswa.
_Avoid_: Auto-grade, nilai AI, nilai sementara

**Validasi**:
Pengesahan nilai akhir dan catatan satu Laporan oleh pengelola yang berwenang atas kelasnya, dengan menyetujui Draf Nilai atau memberi nilai lain. Untuk Laporan kelompok berlaku bagi seluruh anggota.
_Avoid_: Approval, revisi, Penilaian

**Asesmen Onsite**:
Satu asesmen praktik dengan paket soal, target kelas, kode akses, dan Mode Asesmen Onsite atau Take-home. Satu asesmen tetap satu paket; kelas atau waktu berbeda memakai asesmen terpisah.
_Avoid_: Sesi, kuis, quiz, ujian online

**Mode Asesmen**:
Cara waktu Asesmen Onsite berlaku. Onsite = periode live bersama dengan timer global yang dimulai pengelola. Take-home = mahasiswa boleh memulai Percobaan kapan saja sebelum Deadline.
_Avoid_: Tipe asesmen, jadwal

**Deadline**:
Batas akhir Take-home. Setelah lewat, mahasiswa tidak dapat memulai Percobaan dan Percobaan aktif dikumpulkan otomatis.
_Avoid_: Due date, batas waktu tugas pekanan

**Soal Asesmen**:
Butir pertanyaan dalam asesmen yang meminta mahasiswa menulis kode dan menjelaskan solusinya. Soal terkunci setelah asesmen live.
_Avoid_: Pertanyaan, problem, task

**Jawaban Soal**:
Kode dan penjelasan tertulis mahasiswa untuk satu Soal Asesmen dalam satu Percobaan.
_Avoid_: Submission, file jawaban

**Kode Asesmen**:
Kode 6 karakter yang membuka akses ke Asesmen Onsite yang sedang live bagi mahasiswa kelas target.
_Avoid_: Join code, token sesi, password asesmen

**Percobaan**:
Satu kesempatan mengerjakan seluruh Soal Asesmen oleh satu mahasiswa. Hanya boleh ada satu Percobaan per mahasiswa per asesmen.
_Avoid_: Attempt, sesi mahasiswa, submission

**Penilaian**:
Pemberian skor kode dan skor penjelasan pada setiap Jawaban Soal, lalu validasi nilai akhir Percobaan oleh pengelola.
_Avoid_: Grading, koreksi

**Auto-grade Output**:
Pemeriksaan output Kode Jawaban Soal berbahasa Go: LLM 9router mengekstrak input dan output yang diharapkan dari deskripsi Soal, lalu kode dijalankan oleh Runner Go dan output aktualnya dibandingkan dengan output yang diharapkan. Menghasilkan Status Output dan skor kode awal yang dapat diubah pengelola; skor penjelasan tetap dinilai pengelola.
_Avoid_: Eksekusi manual, penilaian AI atas output

**Runner Go**:
Eksekusi kode Go mahasiswa di direktori sementara dengan timeout, batas output, dan concurrency 1. Mode `local` hanya untuk dev Mac; mode `bwrap` untuk VPS Linux; gagal menghasilkan skor kode kosong (fail-closed).
_Avoid_: Sandbox Docker, go run langsung di production

**Status Output**:
Hasil Auto-grade Output: MATCH, MISMATCH, ERROR, TIMEOUT, atau UNSUPPORTED. MATCH memberi skor kode 100; MISMATCH/ERROR/TIMEOUT memberi 0; UNSUPPORTED tidak memberi skor. Kegagalan LLM atau Runner Go membiarkan skor kode kosong.
_Avoid_: Status runner, exit code

**Event Integritas**:
Catatan pasif kejadian selama Percobaan berlangsung: meninggalkan tab, keluar dari mode layar penuh, paste teks, lonjakan input teks, atau flag heuristik gaya penjelasan. Bukan pelanggaran otomatis; hanya indikasi untuk ditinjau pengelola.
_Avoid_: Pelanggaran, cheat log, proctoring

**Indikasi Anticheat**:
Signal pasif pada Event Integritas yang perlu ditinjau pengelola: paste atau lonjakan input pada Kode/penjelasan Jawaban Soal, serta penanda heuristik gaya penjelasan formal/AI-like beserta alasannya. Bukan bukti kecurangan dan tidak mengubah nilai otomatis.
_Avoid_: Deteksi AI, vonis cheating, AI detector
