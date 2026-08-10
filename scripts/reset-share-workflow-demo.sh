#!/usr/bin/env bash
# Reset UR2.27 local demo banks to a known-good state for manual UI testing.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SEED="$ROOT/infrastructure/database/init/21_question_bank_share_demo_seed.sql"

echo "Resetting Share Workflow Demo to known state..."

docker exec -i mcq_db psql -U mcq_user -d mcq_platform < "$SEED"

docker exec mcq_db psql -U mcq_user -d mcq_platform <<'SQL'
-- Share Workflow Demo: instructor2 should start as view-only for manual tests.
UPDATE question_bank_share qbs
SET permission = 'view'
FROM question_bank qb
JOIN "user" owner ON owner.user_id = qb.created_by_user_id
JOIN "user" invitee ON invitee.user_id = qbs.user_id
WHERE qbs.bank_id = qb.bank_id
  AND qb.bank_name = 'Share Workflow Demo'
  AND owner.email = 'instructor@example.com'
  AND invitee.email = 'instructor2@example.com';

SELECT qb.bank_name,
       COUNT(DISTINCT qbq.question_bank_question_id) AS questions,
       invitee.email,
       qbs.permission
FROM question_bank qb
LEFT JOIN question_bank_question qbq ON qbq.bank_id = qb.bank_id
LEFT JOIN question_bank_share qbs ON qbs.bank_id = qb.bank_id
LEFT JOIN "user" invitee ON invitee.user_id = qbs.user_id
WHERE qb.bank_name IN ('Share Workflow Demo', 'Instructor Two Demo Bank')
GROUP BY qb.bank_id, qb.bank_name, invitee.email, qbs.permission
ORDER BY qb.bank_name;
SQL

echo ""
echo "Done. Test with:"
echo "  Instructor 1: instructor@example.com / password123"
echo "  Instructor 2: instructor2@example.com / password123"
echo "  (Use @example.com — NOT @gmail.com)"
echo "  UI: http://localhost:5173 → Question Banks → Share Workflow Demo"
