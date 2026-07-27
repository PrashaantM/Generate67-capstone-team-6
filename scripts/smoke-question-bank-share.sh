#!/usr/bin/env bash
# End-to-end smoke test for UR2.27 question-bank create + share between two instructors.
# Requires: docker compose stack running (backend on :8000).
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
PASS="${SEED_PASSWORD:-password123}"
INSTRUCTOR1="${INSTRUCTOR1_EMAIL:-instructor@example.com}"
INSTRUCTOR2="${INSTRUCTOR2_EMAIL:-instructor2@example.com}"

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

fail() { echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass() { echo -e "${GREEN}PASS:${NC} $*"; }

login() {
  local email="$1"
  curl -sf -X POST "$API/auth/login" \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"$PASS\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])"
}

json_get() {
  python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"
}

add_question() {
  local token="$1"
  local bank_id="$2"
  local text="$3"
  local difficulty="${4:-easy}"
  curl -sf -X POST "$API/banks/$bank_id/questions" \
    -H "Authorization: Bearer $token" \
    -H 'Content-Type: application/json' \
    -d "{
      \"question_text\": \"$text\",
      \"difficulty\": \"$difficulty\",
      \"topic\": \"Share workflow\",
      \"learning_outcome\": \"UR2.27 demo\",
      \"status\": \"active\",
      \"answer_options\": [
        {\"option_text\": \"Wrong answer\"},
        {\"option_text\": \"Correct answer\"},
        {\"option_text\": \"Another wrong answer\"}
      ],
      \"correct_option_indices\": [1]
    }"
}

seed_demo_bank_questions() {
  local token="$1"
  local bank_id="$2"
  add_question "$token" "$bank_id" "Smoke Q1: Which permission is read-only?" "easy" > /dev/null
  add_question "$token" "$bank_id" "Smoke Q2: Which permission allows editing?" "medium" > /dev/null
  add_question "$token" "$bank_id" "Smoke Q3: Who can manage bank shares?" "easy" > /dev/null
}

echo "=== Question bank share smoke test ==="
echo "API: $API"

TOKEN1=$(login "$INSTRUCTOR1") || fail "Instructor 1 login failed"
TOKEN2=$(login "$INSTRUCTOR2") || fail "Instructor 2 login failed"
pass "Both instructors logged in"

# --- Pre-seeded Share Workflow Demo: instructor2 view access on questions ---
DEMO_BANK_ID=$(curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN2" \
  | python3 -c "import sys,json; banks=json.load(sys.stdin); m=[b for b in banks if b.get('bank_name')=='Share Workflow Demo']; print(m[0]['bank_id'] if m else '')" 2>/dev/null || true)

if [[ -n "$DEMO_BANK_ID" ]]; then
  pass "Found pre-seeded Share Workflow Demo (id=$DEMO_BANK_ID)"

  DEMO_DETAIL=$(curl -sf "$API/banks/detail/$DEMO_BANK_ID" -H "Authorization: Bearer $TOKEN2")
  echo "$DEMO_DETAIL" | python3 -c "
import sys, json
b = json.load(sys.stdin)
assert b['can_edit'] is False, b
assert b['can_copy'] is False, b
assert b.get('question_count', 0) >= 3, b
print('ok')
" || fail "Instructor2 demo bank detail should be read-only with 3+ questions"

  DEMO_QUESTIONS=$(curl -sf "$API/banks/$DEMO_BANK_ID/questions" -H "Authorization: Bearer $TOKEN2")
  DEMO_QLEN=$(echo "$DEMO_QUESTIONS" | python3 -c "import sys,json; print(len(json.load(sys.stdin)))")
  [[ "$DEMO_QLEN" -ge 3 ]] || fail "Instructor2 should list 3+ demo questions, got $DEMO_QLEN"
  pass "Instructor2 can read $DEMO_QLEN questions in Share Workflow Demo (view)"

  CREATE_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/banks/$DEMO_BANK_ID/questions" \
    -H "Authorization: Bearer $TOKEN2" \
    -H 'Content-Type: application/json' \
    -d '{"question_text":"Blocked","difficulty":"easy","answer_options":[{"option_text":"A"},{"option_text":"B"}],"correct_option_indices":[0]}')
  [[ "$CREATE_STATUS" == "404" ]] || fail "Instructor2 must not create on view share (got $CREATE_STATUS)"
  pass "Instructor2 cannot add questions to view-only Share Workflow Demo"
else
  pass "Share Workflow Demo not seeded — run infrastructure/database/init/20_question_bank_share_demo_seed.sql"
fi

# COLLAB101: co-instructor + view share must still be read-only (regression test).
COLLAB_BANK_ID=$(curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN2" \
  | python3 -c "import sys,json; banks=json.load(sys.stdin); m=[b for b in banks if b.get('bank_name')=='Share Demo Bank']; print(m[0]['bank_id'] if m else '')" 2>/dev/null || true)
if [[ -n "$COLLAB_BANK_ID" ]]; then
  COLLAB_DETAIL=$(curl -sf "$API/banks/detail/$COLLAB_BANK_ID" -H "Authorization: Bearer $TOKEN2")
  echo "$COLLAB_DETAIL" | python3 -c "
import sys, json
b = json.load(sys.stdin)
assert b['can_edit'] is False, b
print('ok')
" || fail "Co-instructor view share on COLLAB101 must be read-only"
  QID=$(curl -sf "$API/banks/$COLLAB_BANK_ID/questions" -H "Authorization: Bearer $TOKEN2" \
    | python3 -c "import sys,json; qs=json.load(sys.stdin); print(qs[0]['question_id'] if qs else '')")
  if [[ -n "$QID" ]]; then
    ARCHIVE_STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE \
      "$API/banks/$COLLAB_BANK_ID/questions/$QID" -H "Authorization: Bearer $TOKEN2")
    [[ "$ARCHIVE_STATUS" == "404" ]] || fail "Instructor2 must not archive on view share (got $ARCHIVE_STATUS)"
    pass "Instructor2 cannot archive questions on COLLAB view share"
  fi
fi

# Resolve DEMO 101 (instructor1) and INST2-101 (instructor2) courses
DEMO_COURSE=$(curl -sf "$API/courses" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; cs=json.load(sys.stdin); print(next(c['course_id'] for c in cs if c['course_code']=='DEMO 101'))")
INST2_COURSE=$(curl -sf "$API/courses" -H "Authorization: Bearer $TOKEN2" \
  | python3 -c "import sys,json; cs=json.load(sys.stdin); print(next((c['course_id'] for c in cs if c['course_code']=='INST2-101'), ''))")

if [[ -z "$INST2_COURSE" ]]; then
  CREATE_COURSE=$(curl -sf -X POST "$API/courses" -H "Authorization: Bearer $TOKEN2" \
    -H 'Content-Type: application/json' \
    -d '{"course_code":"INST2-101","course_name":"Instructor Two Course"}')
  INST2_COURSE=$(echo "$CREATE_COURSE" | json_get "d['course_id']")
  pass "Created instructor2 course INST2-101 (id=$INST2_COURSE)"
else
  pass "Found instructor2 course INST2-101 (id=$INST2_COURSE)"
fi

SUFFIX=$(date +%s)
BANK_NAME="Smoke Share Bank $SUFFIX"

CREATE_BANK=$(curl -sf -X POST "$API/banks" \
  -H "Authorization: Bearer $TOKEN1" \
  -H 'Content-Type: application/json' \
  -d "{\"course_id\":$DEMO_COURSE,\"bank_name\":\"$BANK_NAME\",\"description\":\"smoke test\",\"status\":\"active\"}")
BANK_ID=$(echo "$CREATE_BANK" | json_get "d['bank_id']")
CAN_MANAGE=$(echo "$CREATE_BANK" | json_get "d['can_manage_shares']")
[[ "$CAN_MANAGE" == "True" ]] || fail "Create response missing can_manage_shares=true (got $CAN_MANAGE)"
pass "Instructor1 created bank $BANK_ID on DEMO 101"

seed_demo_bank_questions "$TOKEN1" "$BANK_ID"
DETAIL=$(curl -sf "$API/banks/detail/$BANK_ID" -H "Authorization: Bearer $TOKEN1")
QCOUNT=$(echo "$DETAIL" | json_get "d['question_count']")
[[ "$QCOUNT" == "3" ]] || fail "Expected 3 questions in new bank, got $QCOUNT"
pass "Added 3 questions to bank $BANK_ID"

# Verify pre-seeded workflow demo bank (from 20_question_bank_share_demo_seed.sql)
SEEDED=$(curl -sf "$API/banks/$DEMO_COURSE" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; banks=json.load(sys.stdin); m=[b for b in banks if b.get('bank_name')=='Share Workflow Demo']; print(m[0]['question_count'] if m else '')" 2>/dev/null || true)
if [[ -n "$SEEDED" && "$SEEDED" -ge 3 ]]; then
  pass "Pre-seeded 'Share Workflow Demo' bank has $SEEDED questions"
else
  pass "Pre-seeded demo bank not found (ok on fresh DB without seed)"
fi

SHARE_VIEW=$(curl -sf -X POST "$API/banks/$BANK_ID/shares" \
  -H "Authorization: Bearer $TOKEN1" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$INSTRUCTOR2\",\"permission\":\"view\"}")
[[ "$(echo "$SHARE_VIEW" | json_get "d['permission']")" == "view" ]] \
  || fail "View share failed"
pass "Shared bank with instructor2 (view)"

SHARED=$(curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN2")
echo "$SHARED" | python3 -c "
import sys, json
banks = json.load(sys.stdin)
match = [b for b in banks if b['bank_name'] == '$BANK_NAME']
assert match, 'Shared bank not visible to instructor2'
b = match[0]
assert b['permission'] == 'view', b
assert b['can_edit'] is False, b
assert b['can_copy'] is False, b
assert b.get('question_count', 0) == 3, b
print('ok')
" || fail "Instructor2 shared-with-me permissions wrong"
pass "Instructor2 sees view-only share in shared-with-me"

curl -sf -X PATCH "$API/banks/$BANK_ID/shares/$(echo "$SHARE_VIEW" | json_get "d['user_id']")" \
  -H "Authorization: Bearer $TOKEN1" \
  -H 'Content-Type: application/json' \
  -d '{"permission":"edit"}' > /dev/null
pass "Upgraded share to edit"

SHARED_EDIT=$(curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN2")
echo "$SHARED_EDIT" | python3 -c "
import sys, json
banks = json.load(sys.stdin)
match = [b for b in banks if b['bank_name'] == '$BANK_NAME']
assert match, 'Bank missing after permission upgrade'
b = match[0]
assert b['can_edit'] is True, b
assert b['can_copy'] is True, b
print('ok')
" || fail "Edit permission not reflected in shared-with-me"
pass "Instructor2 now has edit + copy on shared bank"

I2_BANK=$(curl -sf -X POST "$API/banks" \
  -H "Authorization: Bearer $TOKEN2" \
  -H 'Content-Type: application/json' \
  -d "{\"course_id\":$INST2_COURSE,\"bank_name\":\"I2 Smoke $SUFFIX\",\"status\":\"active\"}")
I2_BANK_ID=$(echo "$I2_BANK" | json_get "d['bank_id']")
[[ "$(echo "$I2_BANK" | json_get "d['can_manage_shares']")" == "True" ]] \
  || fail "Instructor2 create missing can_manage_shares"
pass "Instructor2 created own bank $I2_BANK_ID"

seed_demo_bank_questions "$TOKEN2" "$I2_BANK_ID"
I2_DETAIL=$(curl -sf "$API/banks/detail/$I2_BANK_ID" -H "Authorization: Bearer $TOKEN2")
[[ "$(echo "$I2_DETAIL" | json_get "d['question_count']")" == "3" ]] \
  || fail "Instructor2 bank missing seeded questions"
pass "Added 3 questions to instructor2 bank $I2_BANK_ID"

curl -sf -X POST "$API/banks/$I2_BANK_ID/shares" \
  -H "Authorization: Bearer $TOKEN2" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$INSTRUCTOR1\",\"permission\":\"edit\"}" > /dev/null
pass "Instructor2 shared bank back to instructor1"

I1_SHARED=$(curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN1")
echo "$I1_SHARED" | python3 -c "
import sys, json
banks = json.load(sys.stdin)
assert any(b['bank_id'] == $I2_BANK_ID for b in banks), 'Instructor1 did not receive share'
match = [b for b in banks if b['bank_id'] == $I2_BANK_ID][0]
assert match.get('question_count', 0) == 3, match
print('ok')
" || fail "Bidirectional share failed"
pass "Bidirectional sharing works"

echo ""
echo -e "${GREEN}All smoke checks passed.${NC}"
echo "Manual UI test: http://localhost:5173 → Question Banks"
echo "  Pre-seeded banks (if seed applied):"
echo "    - Share Workflow Demo (DEMO 101, 3 questions, shared view → instructor2)"
echo "    - Instructor Two Demo Bank (INST2-101, 3 questions, shared edit → instructor1)"
echo "  Instructor1: $INSTRUCTOR1 / $PASS"
echo "  Instructor2: $INSTRUCTOR2 / $PASS"
