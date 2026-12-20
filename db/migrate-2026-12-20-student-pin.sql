-- PIN mahasiswa ter-hash (hardening-audit#05).
-- Jalankan sekali pada database existing sebelum menjalankan server baru.
-- Mahasiswa belum punya PIN sampai pengelola membuatnya (Kelola Mahasiswa > Buat PIN).
ALTER TABLE students
  ADD COLUMN pin_hash VARCHAR(255) NULL AFTER class;
