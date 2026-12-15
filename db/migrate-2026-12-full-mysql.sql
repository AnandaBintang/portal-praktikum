-- Tambahan kolom submissions untuk parity penuh JSON -> MySQL.
-- Idempotent untuk MySQL 8: setiap ALTER memakai klausa IF NOT EXISTS
-- hanya bila didukung; bila kolom sudah ada, MariaDB/MySQL modern akan
-- melewatkannya pada versi yang mendukung. Untuk database existing yang
-- belum mempunyai kolom ini, jalankan file ini sekali.
ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS quiz_base_score DECIMAL(5,1) NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_final_score DECIMAL(5,1) NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_is_validated TINYINT(1) NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_status VARCHAR(32) NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_graded_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_graded_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS quiz_previous_feedback MEDIUMTEXT NULL,
  ADD COLUMN IF NOT EXISTS late_override_by VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS late_override_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS late_override_note TEXT NULL,
  ADD COLUMN IF NOT EXISTS regraded_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS regrade_model VARCHAR(128) NULL,
  ADD COLUMN IF NOT EXISTS regrade_rubric VARCHAR(64) NULL;
