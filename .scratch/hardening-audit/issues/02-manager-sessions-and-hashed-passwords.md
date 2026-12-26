# 02: Sesi pengelola dengan password ter-hash

**What to build:** Admin, Dosen, dan Asprak login dengan password miliknya dan server menerbitkan sesi yang diverifikasi di setiap request pengelola. Password disimpan sebagai hash memory-hard, akun lama dimigrasikan dan wajib ganti password saat login pertama, login di-throttle per akun dan per IP, dan nama pemberi nilai diambil dari sesi, bukan dari body. Frontend memakai cookie sesi dan tidak lagi menyimpan token di localStorage.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Tanpa sesi, semua route pengelola tugas pekanan (grade, on-time, quiz-bonus, assignments CRUD, students CRUD, rekap) mengembalikan 401
- [ ] Login salah berulang diblokir sementara; pesan galat seragam
- [ ] Logout dan kedaluwarsa menjadikan sesi tidak berlaku
- [ ] Akun lama tidak lagi bisa login dengan password bersama lama setelah migrasi; wajib ganti password
- [ ] `gradedBy` dan nama pengelola tercatat dari sesi walau body mengirim nama lain
- [ ] Test API membuktikan seluruh poin di atas; password tidak ada dalam bentuk plaintext di tabel pengguna
