# 03: Student Submission & PDF Parsing Engine

**What to build:** Antarmuka publik mahasiswa untuk memilih tugas, mencari nama/NIM melalui searchable dropdown, melihat rincian soal/deadline, dan mengunggah laporan praktikum PDF dengan validasi berkas dan ekstraksi teks instan.

**Blocked by:** 02: Data Layer & Assignment Management

**Status:** ready-for-agent

- [ ] Public assignment view for students with countdown/deadline indicator.
- [ ] Searchable dropdown component for student selection (NIM and Name).
- [ ] Multer upload handler for PDF files with validation and storage in `uploads/submissions/`.
- [ ] Backend PDF text extractor using `pdf-parse` to convert submitted report into clean text.
- [ ] Submission confirmation view for students with upload timestamp (without exposing auto-grading).
