# Spesifikasi Teknis: Redesign Google Forms Minimalist & Palet Merah Crimson

## Problem Statement
Antarmuka sistem saat ini masih bernuansa gelap (dark mode) dengan aksen biru/cyan dan menampilkan informasi teknis yang terlalu padat bagi mahasiswa saat mengumpulkan tugas praktikum. Mahasiswa membutuhkan pengalaman pengisian formulir yang sangat bersih, terbiasa seperti Google Forms asli (latar terang, kartu putih bersih, fokus langsung pada pertanyaan inti), serta identitas warna visual yang konsisten menggunakan warna merah crimson (#8a0b26). Selain itu, lab assistant (Asprak) juga membutuhkan tampilan dashboard monitoring yang selaras dan terintegrasi dalam skema warna merah crimson yang profesional tanpa visual clutter.

## Solution
Melakukan refactor antarmuka secara komprehensif ke Light Mode minimalis bergaya Google Forms asli dengan palet warna utama merah crimson (#8a0b26):
1. Portal Mahasiswa (Formulir Pengumpulan):
   - Mengadopsi tata letak kartu Google Forms sejati di atas latar belakang netral terang lembut (#f1f5f9 / #f8fafc).
   - Kartu header dengan strip aksen merah crimson (#8a0b26) tebal di bagian atas, judul tugas yang tegas, informasi kelas IF-50-REG-04, dan teks indikator wajib.
   - Pemangkasan informasi non-esensial: narasi soal panjang disembunyikan/dihilangkan dari form pengumpulan agar fokus pada 3 pertanyaan inti (Pilihan Modul Tugas dengan radio button merah, Pencarian Nama & NIM mahasiswa, dan Upload berkas PDF laporan).
   - Tombol submit "Kirim" berkontras tinggi berwarna merah crimson (#8a0b26) dengan teks putih (rasio kontras >8:1, melebihi standar WCAG AAA).
2. Portal Asprak & Dosen:
   - Menyelaraskan seluruh palet visual dashboard pengelola ke skema warna merah crimson (#8a0b26) yang serasi.
   - Memperbarui komponen navigasi, kartu statistik (total mahasiswa, sudah kumpul, belum kumpul, terlambat), badge status, tabel pengumpulan, modal grading, modal tambah tugas, dan modal kelola mahasiswa.
3. Kualitas & Desain Anti-Slop:
   - Bebas emoji pada antarmuka dan source code.
   - Tanpa karakter em-dash pada seluruh copy teks.
   - Responsif menyeluruh pada resolusi mobile, tablet, laptop, dan desktop.

## User Stories
1. Sebagai mahasiswa, saya ingin membuka formulir yang bersih dan familiar seperti Google Forms asli dengan latar terang dan kartu putih, agar saya dapat mengumpulkan tugas dengan cepat dan nyaman.
2. Sebagai mahasiswa, saya ingin memilih modul tugas mingguan melalui pilihan radio yang ringkas dan jelas batas waktunya, tanpa terganggu oleh teks butir soal panjang.
3. Sebagai mahasiswa, saya ingin mencari dan memilih nama serta NIM saya dari dropdown yang mudah digunakan di perangkat mobile maupun desktop.
4. Sebagai mahasiswa, saya ingin mengunggah berkas PDF laporan praktikum pada area upload yang jelas, dan melihat nama serta ukuran berkas yang dipilih sebelum menekan tombol Kirim.
5. Sebagai mahasiswa, saya ingin menekan tombol Kirim berwarna merah crimson yang jelas dan mendapatkan modal konfirmasi sukses pengumpulan yang bersih.
6. Sebagai asisten praktikum, saya ingin masuk ke dashboard dengan login modal yang bersih dan konsisten dengan warna merah institusi (#8a0b26).
7. Sebagai asisten praktikum, saya ingin melihat metrik pengumpulan praktikum dan tabel rekap nilai dalam antarmuka yang rapi dan terorganisir tanpa elemen visual yang berlebihan.
8. Sebagai asisten praktikum, saya ingin meninjau analisis auto-grading AI dan melakukan override nilai manual melalui modal review yang konsisten dengan tema merah.

## Implementation Decisions
- Palet Warna: Warna primer #8a0b26 (Crimson Red / Telkom Red), warna latar canvas #f1f5f9 (Light Slate Gray), warna kartu #ffffff (Pure White), hairline border #e2e8f0, teks primer #0f172a, teks sekunder #64748b, dan aksen latar #fdf2f4.
- Tipografi: Inter untuk teks tampilan dan konten umum, JetBrains Mono untuk metadata teknis (NIM, tanggal, kelas, ukuran file).
- Formulir Mahasiswa: Tiga kartu pertanyaan independen dengan padding konsisten, sudut membulat rounded-xl/2xl, dan bayangan lembut shadow-sm.
- Seleksi Mahasiswa (StudentSelect): Refactor komponen dropdown ke mode terang dengan pencarian real-time, highlight item terpilih dengan aksen latar merah muda (#fdf2f4) dan teks merah crimson (#8a0b26).
- Dashboard Asprak & Modals: Diperbarui agar mendukung tema terang/light slate yang bersih dengan aksen merah crimson untuk status, tombol aksi, dan indikator aktif.
- Responsivitas & Aksesibilitas: Semua elemen interaktif memiliki target sentuh minimum 44px dan rasio kontras teks memenuhi WCAG AA/AAA.

## Testing Decisions
- Pengujian Unit & Integrasi: Memverifikasi endpoint API pengumpulan berkas, daftar mahasiswa, dan autentikasi tetap berjalan normal.
- Pengujian Visual & Responsivitas: Menjalankan audit screenshot headless Chromium pada viewport mobile (390px), tablet (768px), laptop (1280px), dan desktop (1440px).
- Validasi Desain: Memastikan nol karakter em-dash, nol emoji, dan kontras warna tombol Kirim terverifikasi memenuhi standar aksesibilitas.

## Out of Scope
- Penambahan otentikasi login multi-role OAuth SSO kampus (tetap menggunakan skema single-identity Asprak dan form mahasiswa publik).
- Migrasi penyimpanan database JSON ke database SQL eksternal.

## Further Notes
- Palet warna merah primer diekstraksi dari sampel visual pengguna yaitu #8a0b26.
