-- Akun Telegram pengelola dan pesan bot yang mewakili tiap permintaan Validasi.
ALTER TABLE users
  ADD COLUMN telegram_chat_id VARCHAR(32) NULL,
  ADD COLUMN notify_telegram TINYINT(1) NOT NULL DEFAULT 0,
  ADD UNIQUE KEY uq_users_telegram (telegram_chat_id);

ALTER TABLE validation_requests
  ADD COLUMN telegram_chat_id VARCHAR(32) NULL,
  ADD COLUMN telegram_message_id BIGINT NULL,
  ADD COLUMN telegram_prompt_id BIGINT NULL,
  ADD INDEX idx_request_telegram (telegram_chat_id);
