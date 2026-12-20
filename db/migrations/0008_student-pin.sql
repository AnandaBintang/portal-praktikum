-- PIN mahasiswa ter-hash (hardening-audit#05).
-- Mahasiswa belum punya PIN sampai pengelola membuatnya (Kelola Mahasiswa > Buat PIN).
ALTER TABLE students
  ADD COLUMN pin_hash VARCHAR(255) NULL AFTER class;
