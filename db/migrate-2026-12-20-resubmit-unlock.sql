-- Kunci pengumpulan ulang untuk submission VALIDATED (hardening-audit#06).
-- Jalankan sekali pada database existing sebelum menjalankan server baru.
ALTER TABLE submissions
  ADD COLUMN resubmit_unlocked_by VARCHAR(255) NULL,
  ADD COLUMN resubmit_unlocked_at DATETIME NULL;
