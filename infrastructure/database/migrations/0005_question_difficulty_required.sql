-- Question creation is moving to require a difficulty. Existing rows that
-- predate that requirement may still have difficulty = NULL, and a bare
-- ALTER COLUMN ... SET NOT NULL fails outright if any such row exists, so
-- backfill first. 'medium' is a neutral placeholder; instructors can revise
-- it per question afterwards. Safe to run more than once.
UPDATE question SET difficulty = 'medium' WHERE difficulty IS NULL;

ALTER TABLE question ALTER COLUMN difficulty SET NOT NULL;
