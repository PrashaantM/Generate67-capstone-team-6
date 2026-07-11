-- Dev seed: demo question bank for instructor@example.com (Feature 9 local testing)
INSERT INTO question_bank (course_id, created_by_user_id, bank_name, description, status)
SELECT c.course_id, u.user_id, 'Demo Question Bank', 'Seed bank for local CSV import testing', 'active'
FROM "user" u
JOIN course c ON c.created_by_user_id = u.user_id
WHERE u.email = 'instructor@example.com'
  AND NOT EXISTS (
    SELECT 1 FROM question_bank qb WHERE qb.created_by_user_id = u.user_id
  )
ORDER BY c.course_id
LIMIT 1;
