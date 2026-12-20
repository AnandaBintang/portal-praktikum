-- Tambahan format teks soal onsite: rich (HTML tersanitasi) atau markdown.
-- Soal lama default markdown agar teks polos lama tetap aman dirender.
ALTER TABLE onsite_questions
  ADD COLUMN prompt_format VARCHAR(16) NOT NULL DEFAULT 'markdown' AFTER prompt;
