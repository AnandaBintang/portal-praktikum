-- Tambahan format teks soal onsite: rich (HTML tersanitasi) atau markdown.
-- Soal lama default markdown agar teks polos lama tetap aman dirender.
-- Jalankan sekali pada database existing (MySQL 8 tidak mendukung ADD COLUMN IF NOT EXISTS).
ALTER TABLE onsite_questions
  ADD COLUMN prompt_format VARCHAR(16) NOT NULL DEFAULT 'markdown' AFTER prompt;
