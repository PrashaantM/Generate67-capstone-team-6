-- Remove local smoke/test courses that are not part of the official demo seed.
-- Keeps: DEMO101, INST101, COLL101.
-- Usage:
--   docker exec -i mcq_db psql -U mcq_user -d mcq_platform < scripts/cleanup-non-demo-courses.sql

BEGIN;

-- Prefer renaming legacy codes onto the normalized demo codes when still present.
UPDATE course SET course_code = 'DEMO101'
WHERE course_code IN ('DEMO 101', 'DEMO101');

UPDATE course SET course_code = 'INST101'
WHERE course_code IN ('INST2-101', 'INST101');

UPDATE course SET course_code = 'COLL101'
WHERE course_code IN ('COLLAB101', 'COLL101');

-- Drop everything else (pytest/smoke leftovers like TAINV*, TABLKE*, FR*, PRB*).
DELETE FROM course
WHERE course_code NOT IN ('DEMO101', 'INST101', 'COLL101');

COMMIT;

SELECT course_id, course_code, course_name, status
FROM course
ORDER BY course_code;
