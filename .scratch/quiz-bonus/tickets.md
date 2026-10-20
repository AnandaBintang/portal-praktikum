# Tiket Implementasi - Bonus Quizizz Mingguan

Acuan: `.scratch/quiz-bonus/spec.md`. Aturan user final: rank1 bebas laprak (boleh kosong, 100), rank2 +10, rank3 +5 (dari nilai akhir, mentok 100), langsung tervalidasi, input manual 3 NIM, scope week sama.

## T1 - TDD logic murni + unit test
- File: `server/gradingLogic.js` (tambah `applyQuizBonus`, `validateQuizBonusInput`), `test/runner.js` (tambah Test Quiz Bonus).
- RED: tulis test dulu (rank1->100, rank2 85->95, rank2 95->100 mentok, rank3 90->95, rank3 98->100, rank null no-op, input non-angka, validasi: duplikat NIM ditolak, NIM luar kelas ditolak, NIM kosong boleh).
- GREEN: implement minimal. Jalankan `npm test` hijau.

## T2 - Backend endpoint quiz-bonus + hook grade/submit
- File: `server.js`.
- `GET /api/quiz-bonus` (filter assignmentId/class).
- `POST /api/quiz-bonus` upsert + efek submission (rank1 buat record tanpa file + override 100; rank2/3 hanya jika submission ada, else skipped).
- Hook `PUT /api/submissions/:id/grade`: re-apply bonus setelah regrade manual.
- Hook `POST /api/submissions`: re-apply bonus jika mahasiswa upload susulan setelah bonus dicatat.
- Verifikasi via curl: buat bonus, cek submissions.json, cek skipped, cek regrade tidak hapus bonus.

## T3 - Frontend QuizBonusModal + dashboard
- File baru: `src/components/QuizBonusModal.tsx`.
- Ubah: `src/components/AsprakDashboard.tsx` (tombol Bonus Quiz + badge quizRank + label Bebas Laprak + filter QUIZ_BONUS), `src/App.tsx` (fetch quiz-bonus, teruskan prop).
- Update `SubmissionItem` di GradingModal.tsx (field quizRank/quizBonus/quizBonusBy/quizBonusAt opsional).
- `npm run build` sukses.

## T4 - Banner mahasiswa + kunci GradingModal
- File: `src/App.tsx` (banner rank1 hijau bebas laprak, banner rank2/3 biru +bonus), `src/components/GradingModal.tsx` (banner info + kunci input nilai saat rank1).
- Form upload rank1 tetap bisa dipakai (opsional), tidak diblokir.
- Screenshot desktop + mobile.

## T5 - Verifikasi akhir + commit
- `npm test && npm run build` hijau.
- curl health + endpoint bonus di live domain.
- Audit diff: tanpa em-dash/en-dash/emoji, tanpa sebut vendor AI.
- Restart server port 5230, screenshot visual, commit AnandaBintang.
