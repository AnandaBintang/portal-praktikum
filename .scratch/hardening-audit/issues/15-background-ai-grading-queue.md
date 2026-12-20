# 15: Penilaian AI di latar belakang

**What to build:** Mahasiswa mendapat respons segera setelah berkas tersimpan; penilaian AI berjalan sebagai pekerjaan latar belakang dengan status antri, menilai, selesai, atau gagal, retry otomatis dengan backoff, dan idempoten per submission. Dashboard menampilkan status tersebut.

**Blocked by:** 14

**Status:** ready-for-agent

- [ ] Respons upload tidak menunggu layanan AI (test dengan AI palsu lambat)
- [ ] Status berpindah antri -> menilai -> selesai/gagal dan terlihat lewat API dan dashboard
- [ ] Kegagalan transien diulang otomatis; pekerjaan yang sama tidak menilai dua kali
- [ ] Setelah restart server, pekerjaan yang belum selesai dilanjutkan
