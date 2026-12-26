-- Kunci pengumpulan ulang untuk submission VALIDATED (hardening-audit#06).
ALTER TABLE submissions
  ADD COLUMN resubmit_unlocked_by VARCHAR(255) NULL,
  ADD COLUMN resubmit_unlocked_at DATETIME NULL;
