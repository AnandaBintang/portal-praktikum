# 04: AI Auto-Grading Engine via 9Router

**What to build:** Integrasi backend ke endpoint AI 9Router lokal untuk mengevaluasi teks laporan praktikum mahasiswa berdasarkan rubrik penilaian (skor 80 untuk kode tanpa penjelasan, 100 untuk penjelasan lengkap dan jelas, penalti -5 poin per hari keterlambatan, batas bawah 60).

**Blocked by:** 03: Student Submission & PDF Parsing Engine

**Status:** ready-for-agent

- [ ] AI client connecting to `http://127.0.0.1:20128/v1/chat/completions` with bearer token auth.
- [ ] Prompt template encoding rubric criteria: base 80-100 depending on explanation depth and clarity.
- [ ] Automatic calculation of late penalty: -5 points per day late past the assignment deadline, clamped at threshold 60.
- [ ] Safe JSON extraction parser to capture suggested score and evaluation feedback notes.
- [ ] Storage of grading result as a draft recommendation associated with the submission record.
