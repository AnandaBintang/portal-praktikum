# Tiket Implementasi - Pengumpulan Kelompok

Acuan: `.scratch/group-submission/spec.md`. Aturan user final: flag per tugas, satu nilai
semua anggota, min 2 orang, satu perwakilan upload, sekelas.

## G1 - TDD logic grup + schema MySQL
- `server/gradingLogic.js`: tambah `validateGroupMembers`. `test/runner.js`: Test Group
  (valid 3 orang, tolak <2, tolak duplikat ketua di anggota, tolak NIM luar kelas,
  tolak NIM tidak terdaftar, tolak tugas non-grup tapi kirim anggota).
- RED dulu (test gagal), GREEN (implementasi), `npm test` hijau.
- `db/schema.sql`: 3 kolom submissions (`group_id`, `group_members`, `is_group_leader`) +
  index + kolom assignments `is_group_task`.
- `server/mysqlMirror.js` + `scripts/migrate_json_to_mysql.js` +
  `scripts/validate_mysql_migration.js`: ikutkan field baru.

## G2 - Backend submit grup + propagasi grade
- `server.js`: POST/PUT assignments terima `isGroupTask`; POST submissions terima
  `groupMemberNims`, grading sekali, N records 1 groupId, hook quiz per anggota;
  PUT grade propagasi ke semua anggota + re-apply quiz per NIM.
- Verifikasi curl: buat tugas grup, submit 3 orang, grade propagate, quiz individual.

## G3 - Frontend form + dashboard + grading
- `AssignmentModal` checkbox + `AssignmentItem.isGroupTask`; `App` panel anggota +
  validasi + success count; `AsprakDashboard` badge + filter GROUP; `GradingModal`
  info anggota + catatan propagasi.
- `npm run build` sukses, screenshot desktop+mobile.

## G4 - Verifikasi akhir + commit
- `npm test && npm run build` hijau, validasi MySQL PASSED, live check, audit diff,
  commit AnandaBintang (data JSON live JANGAN ikut).
