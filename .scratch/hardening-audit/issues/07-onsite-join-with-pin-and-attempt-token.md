# 07: Join Asesmen Onsite dengan PIN dan token Percobaan

**What to build:** Mahasiswa masuk dengan Kode Asesmen, NIM, dan PIN; server menerbitkan token per Percobaan yang wajib untuk autosave, run, submit, dan pengiriman Event Integritas. Pencarian kode hanya mengembalikan metadata asesmen, bukan roster kelas. Kode Asesmen dibuat dengan sumber acak aman dan join di-rate-limit.

**Blocked by:** 04, 05

**Status:** ready-for-agent

- [ ] Join dengan PIN salah ditolak; tanpa token Percobaan, autosave/run/submit/events ditolak
- [ ] Token satu Percobaan tidak berlaku untuk Percobaan lain
- [ ] Respons pencarian kode tidak memuat NIM atau nama mahasiswa lain
- [ ] Kode baru berasal dari generator acak aman; percobaan tebak kode dibatasi
- [ ] Alur Take-home dan Onsite tetap benar (test API)
