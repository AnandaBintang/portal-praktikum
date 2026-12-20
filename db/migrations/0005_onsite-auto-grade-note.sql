-- Catatan review kode otomatis (LLM) pada jawaban asesmen onsite.
ALTER TABLE onsite_answers
  ADD COLUMN auto_grade_note MEDIUMTEXT NULL AFTER output_status;
