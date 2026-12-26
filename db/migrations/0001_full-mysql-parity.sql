-- Tambahan kolom submissions untuk parity penuh JSON -> MySQL.
-- Dijalankan oleh runner migrasi (pnpm migrate) tepat satu kali.
ALTER TABLE submissions
  ADD COLUMN quiz_base_score DECIMAL(5,1) NULL,
  ADD COLUMN quiz_previous_final_score DECIMAL(5,1) NULL,
  ADD COLUMN quiz_previous_is_validated TINYINT(1) NULL,
  ADD COLUMN quiz_previous_status VARCHAR(32) NULL,
  ADD COLUMN quiz_previous_graded_at DATETIME NULL,
  ADD COLUMN quiz_previous_graded_by VARCHAR(255) NULL,
  ADD COLUMN quiz_previous_feedback MEDIUMTEXT NULL,
  ADD COLUMN late_override_by VARCHAR(255) NULL,
  ADD COLUMN late_override_at DATETIME NULL,
  ADD COLUMN late_override_note TEXT NULL,
  ADD COLUMN regraded_at DATETIME NULL,
  ADD COLUMN regrade_model VARCHAR(128) NULL,
  ADD COLUMN regrade_rubric VARCHAR(64) NULL;
