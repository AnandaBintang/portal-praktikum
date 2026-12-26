# 03: Scope kelas dan prodi pada route pengelola

**What to build:** Setiap route pengelola menegakkan kelas dan prodi yang ditugaskan kepada pengguna sesi: Asprak hanya melihat dan mengubah data kelasnya, Admin dan Dosen Koordinator melihat semuanya. Daftar mahasiswa, submission, dan rekap hanya tersedia untuk pengelola.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Asprak ditolak (403) saat menilai, menandai tepat waktu, mengisi Quiz Bonus, atau mengubah tugas/mahasiswa di luar kelasnya
- [ ] Daftar mahasiswa dan submission tidak lagi dapat dibaca tanpa sesi pengelola, dan hanya memuat kelas yang berwenang
- [ ] CSV rekap terfilter sesuai kelas berwenang
- [ ] Admin dan Dosen Koordinator ('*') tetap melihat semua
- [ ] Matriks otorisasi tercakup test API untuk setiap peran
