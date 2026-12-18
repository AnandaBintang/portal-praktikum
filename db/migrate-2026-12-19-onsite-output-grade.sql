-- Kolom hasil auto-grade output pada jawaban asesmen onsite.
-- Jalankan sekali pada database existing (MySQL 8 tidak mendukung ADD COLUMN IF NOT EXISTS).
ALTER TABLE onsite_answers
  ADD COLUMN expected_input MEDIUMTEXT NULL AFTER explanation,
  ADD COLUMN expected_output MEDIUMTEXT NULL AFTER expected_input,
  ADD COLUMN actual_output MEDIUMTEXT NULL AFTER expected_output,
  ADD COLUMN output_status VARCHAR(16) NULL AFTER actual_output;
