-- Token per Percobaan Asesmen Onsite (hardening-audit#07).
-- Jalankan sekali pada database existing sebelum menjalankan server baru.
-- Percobaan yang sedang berjalan harus join ulang (NIM + PIN) untuk mendapat token.
ALTER TABLE onsite_attempts
  ADD COLUMN token_hash CHAR(64) NULL AFTER integrity_events;
