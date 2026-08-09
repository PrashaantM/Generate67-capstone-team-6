-- Remove local smoke/test courses that are not part of the official demo seed.
-- Keeps: DEMO101, INST101, COLL101.
-- Usage:
--   docker exec -i mcq_db psql -U mcq_user -d mcq_platform < scripts/cleanup-non-demo-courses.sql

BEGIN;

-- Normalize legacy demo codes onto the UI-compatible forms first.
UPDATE course SET course_code = 'DEMO101'
WHERE course_code = 'DEMO 101';

UPDATE course SET course_code = 'INST101'
WHERE course_code = 'INST2-101'
  AND NOT EXISTS (
      SELECT 1 FROM course c2 WHERE c2.course_code = 'INST101'
  );

UPDATE course SET course_code = 'COLL101'
WHERE course_code = 'COLLAB101'
  AND NOT EXISTS (
      SELECT 1 FROM course c2 WHERE c2.course_code = 'COLL101'
  );

-- Collect non-demo courses (includes leftover legacy codes when normalized siblings exist).
CREATE TEMP TABLE _non_demo_courses AS
SELECT course_id
FROM course
WHERE course_code NOT IN ('DEMO101', 'INST101', 'COLL101');

-- Dependents that do not cascade from course.
DELETE FROM question_bank
WHERE course_id IN (SELECT course_id FROM _non_demo_courses);

DELETE FROM course_member
WHERE course_id IN (SELECT course_id FROM _non_demo_courses);

DELETE FROM question_label
WHERE course_id IN (SELECT course_id FROM _non_demo_courses);

-- Offerings cascade exams/rosters/TA assignments in most schemas.
DELETE FROM course_offering
WHERE course_id IN (SELECT course_id FROM _non_demo_courses);

DELETE FROM course
WHERE course_id IN (SELECT course_id FROM _non_demo_courses);

DROP TABLE _non_demo_courses;

COMMIT;

SELECT course_id, course_code, course_name, status
FROM course
ORDER BY course_code;
