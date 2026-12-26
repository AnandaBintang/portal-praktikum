# 26: CI dan kebersihan repo

**What to build:** Setiap perubahan menjalankan test logika, test API, typecheck, dan build di CI. Kredensial pada skrip Puppeteer dibaca dari variabel lingkungan, dan berkas spesifikasi/tiket tidak ikut dalam bundel aplikasi maupun artefak build.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Pipeline CI hijau pada cabang utama dan gagal bila test atau typecheck gagal
- [ ] Tidak ada password tertulis di skrip repo
- [ ] Artefak build tidak berisi folder spesifikasi/tiket
- [ ] README singkat menjelaskan cara menjalankan test dan skrip visual
