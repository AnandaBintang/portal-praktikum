-- Mode asesmen onsite: onsite (live bersama, timer global) atau takehome (deadline).
ALTER TABLE onsite_assessments
  ADD COLUMN mode VARCHAR(16) NOT NULL DEFAULT 'onsite' AFTER target_classes;
