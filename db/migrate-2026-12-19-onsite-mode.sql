-- Mode asesmen onsite: onsite (live bersama, timer global) atau takehome (deadline).
-- Jalankan sekali pada database existing (MySQL 8 tidak mendukung ADD COLUMN IF NOT EXISTS).
ALTER TABLE onsite_assessments
  ADD COLUMN mode VARCHAR(16) NOT NULL DEFAULT 'onsite' AFTER target_classes;
