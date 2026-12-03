# 07: MySQL Orphan Submissions week-17 (kel3 lama)

**What to build:** Bersihkan / rekonsiliasi 4 record orphan di MySQL yang tidak ada di `data/submissions.json` (JSON = sumber baca portal, jadi portal aman, tapi validasi `validate_mysql_migration.js` FAILED).

**Blocked by:** None (data issue, bukan code issue)

**Status:** needs-triage

**Konteks:**
- Validasi: `json=564 mysql=568`, 4 orphan: `sub-1793073068889`, `sub-1793073089741-108112500017`, `sub-1793073089741-108112500126`, `sub-1793073089741-108112500198`
- Semua: assignment `week-17`, class `05-05`, group `grp-1793073089741`, file `normalisasi basis data_kel3.pdf`, upload `2026-10-27 03:51:08`, draft 32
- Grup baru jam `08:49:38` file `KELOMPOK3_STUDY CASE 4.pdf` (group `grp-1793090998608`) sudah ganti untuk 3 NIM di JSON
- `108112500017` (VIVI FADILAH NURAINI) hanya punya record lama, tidak ikut grup baru

**Opsi (user pilih "3 aja dulu" = tunda, jangan hapus):**
- [ ] Opsi A: hapus 3 orphan yang sudah punya record baru, kembalikan VIVI ke JSON
- [ ] Opsi B: hapus semua 4 dari MySQL (VIVI jadi belum pernah kumpul)
- [ ] Opsi C (dipilih sementara): biarkan dulu, validasi tetap merah tapi portal aman

**Acceptance:**
- [ ] `node scripts/validate_mysql_migration.js` PASSED (`VALIDATION PASSED: json == mysql`)
- [ ] Tidak ada data mahasiswa asli yang hilang (cek VIVI 108112500017)
- [ ] File fisik upload dicek sebelum hapus permanen
