-- Normalize legacy UR2.27 share levels (copy/manage) to the current view/edit model.
-- Safe to run more than once.

UPDATE question_bank_share
SET permission = 'edit'
WHERE permission IN ('copy', 'manage');

ALTER TABLE question_bank_share
    DROP CONSTRAINT IF EXISTS question_bank_share_permission_check;

ALTER TABLE question_bank_share
    ADD CONSTRAINT question_bank_share_permission_check
    CHECK (permission IN ('view', 'edit'));
