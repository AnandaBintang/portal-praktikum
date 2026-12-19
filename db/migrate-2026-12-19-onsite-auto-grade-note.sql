-- Catatan review kode otomatis (LLM) pada jawaban asesmen onsite.
-- Jalankan sekali pada database existing (MySQL 8 tidak mendukung ADD COLUMN IF NOT EXISTS).
ALTER TABLE onsite_answers
  ADD COLUMN auto_grade_note MEDIUMTEXT NULL AFTER output_status;
