#!/usr/bin/env bash
# FR3.1 smoke: exam coverage count on question bank questions.
# Requires docker compose stack (backend :8000).
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
PASS="${SEED_PASSWORD:-password123}"
EMAIL="${INSTRUCTOR_EMAIL:-instructor@example.com}"

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'
fail() { echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass() { echo -e "${GREEN}PASS:${NC} $*"; }

TOKEN=$(curl -sf -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login failed"

auth() { echo "Authorization: Bearer $TOKEN"; }

COURSES=$(curl -sf "$API/courses" -H "$(auth)")
COURSE_ID=$(echo "$COURSES" | python3 -c "
import sys,json
courses=json.load(sys.stdin)
for c in courses:
    if c.get('course_code')=='DEMO 101':
        print(c['course_id']); break
else:
    print(courses[0]['course_id'] if courses else '')
")
[[ -n "$COURSE_ID" ]] || fail "no course found"

BANKS=$(curl -sf "$API/banks/$COURSE_ID" -H "$(auth)")
BANK_ID=$(echo "$BANKS" | python3 -c "
import sys,json
banks=json.load(sys.stdin)
active=[b for b in banks if b.get('status')!='archived' and (b.get('question_count') or 0)>0]
print(active[0]['bank_id'] if active else '')
")
[[ -n "$BANK_ID" ]] || fail "no bank with questions on course $COURSE_ID"

QUESTIONS=$(curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$(auth)")
echo "$QUESTIONS" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert isinstance(qs,list) and len(qs)>0, 'expected questions'
for q in qs:
    assert 'exam_coverage_count' in q, f'missing exam_coverage_count on q={q.get(\"question_id\")}'
    assert isinstance(q['exam_coverage_count'], int) and q['exam_coverage_count'] >= 0
print('questions', len(qs), 'sample_coverage', qs[0]['exam_coverage_count'])
" || fail "questions response missing exam_coverage_count"

pass "GET /banks/$BANK_ID/questions includes exam_coverage_count (FR3.1)"

OFFERINGS=$(curl -sf "$API/courses/$COURSE_ID/offerings" -H "$(auth)")
OFFERING_ID=$(echo "$OFFERINGS" | python3 -c "
import sys,json
offs=json.load(sys.stdin)
active=[o for o in offs if o.get('status')!='archived']
print(active[0]['offering_id'] if active else '')
")
[[ -n "$OFFERING_ID" ]] || fail "no offering on course $COURSE_ID"

QID=$(echo "$QUESTIONS" | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['question_id'])")
BEFORE=$(echo "$QUESTIONS" | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['exam_coverage_count'])")

# Questions are only attachable if the bank is assigned to the offering.
ASSIGN_CODE=$(curl -s -o /tmp/fr31_assign.json -w "%{http_code}" -X POST \
  "$API/offerings/$OFFERING_ID/banks" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"bank_id\":$BANK_ID}")
if [[ "$ASSIGN_CODE" != "201" && "$ASSIGN_CODE" != "200" ]]; then
  # 409 already assigned is fine
  echo "$ASSIGN_CODE" | grep -q . && grep -q 'already assigned\|Already' /tmp/fr31_assign.json 2>/dev/null \
    || [[ "$ASSIGN_CODE" == "409" ]] \
    || fail "assign bank to offering failed ($ASSIGN_CODE): $(cat /tmp/fr31_assign.json)"
fi
pass "Bank $BANK_ID assigned (or already assigned) to offering $OFFERING_ID"

EXAM=$(curl -sf -X POST "$API/exams" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"FR31 Coverage Smoke $(date +%s)\",\"exam_date\":\"2026-11-01\",\"instructions\":\"smoke\",\"total_marks\":10}")
EXAM_ID=$(echo "$EXAM" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])") \
  || fail "create exam failed: $EXAM"

ATTACH_CODE=$(curl -s -o /tmp/fr31_attach.json -w "%{http_code}" -X POST "$API/exams/$EXAM_ID/questions/bulk" \
  -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"questions\":[{\"question_id\":$QID,\"question_number\":1,\"marks\":1,\"is_mandatory\":false}]}")
[[ "$ATTACH_CODE" == "201" ]] || fail "bulk attach failed ($ATTACH_CODE): $(cat /tmp/fr31_attach.json)"

AFTER_LIST=$(curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$(auth)")
AFTER=$(echo "$AFTER_LIST" | python3 -c "
import sys,json
qid=int('$QID')
for q in json.load(sys.stdin):
    if q['question_id']==qid:
        print(q['exam_coverage_count']); break
else:
    print(-1)
")

python3 -c "
before=int('$BEFORE'); after=int('$AFTER')
assert after == before + 1, f'expected +1 after attach (before={before}, after={after})'
print(f'before={before} after={after}')
" || fail "coverage did not increase after attaching question to exam"

pass "Coverage rose after attaching question $QID to exam $EXAM_ID ($BEFORE -> $AFTER)"

DEL_CODE=$(curl -s -o /tmp/fr31_del.json -w "%{http_code}" -X DELETE "$API/exams/$EXAM_ID" -H "$(auth)")
if [[ "$DEL_CODE" != "204" && "$DEL_CODE" != "200" ]]; then
  curl -sf -X PATCH "$API/exams/$EXAM_ID" -H "$(auth)" -H 'Content-Type: application/json' \
    -d '{"status":"archived"}' >/dev/null 2>&1 \
    || curl -sf -X PATCH "$API/exams/$EXAM_ID/status" -H "$(auth)" -H 'Content-Type: application/json' \
         -d '{"status":"archived"}' >/dev/null 2>&1 \
    || fail "could not delete/archive exam $EXAM_ID ($DEL_CODE: $(cat /tmp/fr31_del.json))"
fi

FINAL_LIST=$(curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$(auth)")
FINAL=$(echo "$FINAL_LIST" | python3 -c "
import sys,json
qid=int('$QID')
for q in json.load(sys.stdin):
    if q['question_id']==qid:
        print(q['exam_coverage_count']); break
")

python3 -c "
before=int('$BEFORE'); final=int('$FINAL')
assert final == before, f'expected coverage to return to {before} after cleanup, got {final}'
" || fail "coverage did not return to baseline after cleanup (got $FINAL, want $BEFORE)"

pass "Coverage returned to $FINAL after exam cleanup"
echo -e "${GREEN}All FR3.1 smoke checks passed.${NC}"
echo "Manual UI: http://localhost:5173 → login $EMAIL / $PASS"
echo "  Question Banks → DEMO 101 → bank_id=$BANK_ID → look for 'Used in N exam(s)' on question cards"
