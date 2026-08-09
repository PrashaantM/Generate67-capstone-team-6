-- Adds rich-text Standard Rules / Academic Integrity Statement fields to the
-- exam front page, alongside the existing instructions column (now also
-- rich text -- see app/services/rich_text.py). Both are nullable: NULL means
-- "use the default boilerplate text" rather than an instructor-customized
-- one. See migrations/0028_exam_rich_text_fields.sql for already-running
-- databases.

ALTER TABLE exam
    ADD COLUMN IF NOT EXISTS standard_rules TEXT;

ALTER TABLE exam
    ADD COLUMN IF NOT EXISTS integrity_statement TEXT;
