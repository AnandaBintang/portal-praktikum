# 21: Log audit perubahan nilai

**What to build:** Setiap aksi yang mengubah nilai (validasi, regrade, bonus quiz, tandai tepat waktu, unlock resubmit, penilaian onsite) mencatat siapa, kapan, nilai lama dan baru, serta sumbernya; Admin dapat melihat dan memfilter log.

**Blocked by:** 11

**Status:** ready-for-agent

- [ ] Tiap aksi di atas menambah satu entri log dengan pelaku dari sesi
- [ ] Log tidak dapat diubah lewat API
- [ ] Admin dapat menelusuri per submission atau per mahasiswa
- [ ] Test API membuktikan nilai lama dan baru tercatat benar termasuk propagasi kelompok
