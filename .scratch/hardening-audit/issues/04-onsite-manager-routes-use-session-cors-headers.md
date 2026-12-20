# 04: Route onsite pengelola memakai sesi, CORS dan header keamanan

**What to build:** Parameter `actor` dihapus dari semua route pengelola Asesmen Onsite dan dari frontend; yang menentukan wewenang adalah sesi. Soal Asesmen tidak dapat dibaca non-pengelola sebelum asesmen live. CORS dibatasi ke origin portal dan header keamanan standar (CSP, frame protection, no-sniff, HSTS di balik HTTPS) dipasang.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Semua route pengelola onsite mengembalikan 401 tanpa sesi dan 403 untuk asesmen di luar wewenang; `actor` pada query/body tidak berpengaruh
- [ ] Daftar soal tidak bisa diambil tanpa sesi pengelola berwenang saat asesmen DRAFT
- [ ] Permintaan lintas-origin dari origin tak dikenal tidak mendapat izin CORS
- [ ] Respons memuat header keamanan yang disepakati
- [ ] Dashboard onsite tetap berfungsi penuh dengan sesi (diperiksa lewat skrip visual)
