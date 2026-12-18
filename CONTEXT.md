# Portal Praktikum

Portal praktikum untuk tugas pekanan dan asesmen onsite mahasiswa, dengan pengelolaan oleh admin, asisten praktikum, dan dosen.

## Language

**Asesmen Onsite**:
Satu ujian praktik dengan paket soal, target kelas, kode akses, dan satu periode live dengan timer global. Satu asesmen adalah satu kesempatan live; kelas atau waktu berbeda memakai asesmen terpisah.
_Avoid_: Sesi, kuis, quiz, ujian online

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

**Event Integritas**:
Catatan pasif kejadian mahasiswa meninggalkan tab atau keluar dari mode layar penuh selama Percobaan berlangsung. Bukan pelanggaran otomatis.
_Avoid_: Pelanggaran, cheat log, proctoring
