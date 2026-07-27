#!/usr/bin/env bash
# Question-bank requirements checklist smoke.
# Maps API checks to UR2.2 / UR2.3 / UR2.4 / FR3.5 (MVP bank scope).
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
EMAIL="${SMOKE_EMAIL:-instructor@example.com}"
PASS="${SMOKE_PASS:-password123}"
STAMP="$(date +%s)"
RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'

fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }

TOKEN=$(curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login (auth prerequisite)"
auth(){ echo "Authorization: Bearer $TOKEN"; }
pass "UR auth: instructor login"

CID=$(curl -sf "$API/courses" -H "$(auth)" | python3 -c "
import sys,json
courses=json.load(sys.stdin)
demo=next((c for c in courses if c.get('course_code')=='DEMO 101'), None)
print((demo or courses[0])['course_id'])
") || fail "list courses"

# UR2.2 — create / list banks for a course
BANK=$(curl -sf -X POST "$API/banks" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"course_id\":$CID,\"bank_name\":\"Req Checklist $STAMP\",\"status\":\"active\"}")
BID=$(echo "$BANK" | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])")
LIST_BANKS=$(curl -sf "$API/banks/$CID" -H "$(auth)")
echo "$LIST_BANKS" | python3 -c "
import sys,json
banks=json.load(sys.stdin)
assert any(b['bank_id']==$BID for b in banks)
" || fail "bank not listed for course"
pass "UR2.2: create + list question bank ($BID)"

# UR2.3 — add questions with correct / accepted answers
MC=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Pick four","difficulty":"easy","question_type":"mc","answer_options":[{"option_text":"3"},{"option_text":"4"}],"correct_option_indices":[1]}')
SA=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Water formula?","difficulty":"medium","question_type":"short_answer","accepted_answers":[{"answer_text":"H2O"},{"answer_text":"water"}]}')
CL=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"[x] + [y] = 2","difficulty":"hard","question_type":"cloze","accepted_answers":[{"answer_text":"1","blank_key":"x"},{"answer_text":"1","blank_key":"y"}]}')

python3 - <<PY
import json
mc=json.loads('''$MC''')
sa=json.loads('''$SA''')
cl=json.loads('''$CL''')
assert any(o['is_correct'] for o in mc['answer_options'])
assert sa['exam_eligible'] is False and all(not o['is_displayed'] for o in sa['answer_options'])
assert cl['exam_eligible'] is False and {o['blank_key'] for o in cl['answer_options']}=={'x','y'}
print(mc['question_id'], sa['question_id'], cl['question_id'])
PY
QIDS=($(python3 - <<PY
import json
print(json.loads('''$MC''')['question_id'])
print(json.loads('''$SA''')['question_id'])
print(json.loads('''$CL''')['question_id'])
PY
))
pass "UR2.3 / FR3.5: MC + short_answer + cloze in one bank"

# UR2.4 — tags
curl -sf -X POST "$API/banks/$BID/questions/${QIDS[0]}/tags" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"tag":"req-check"}' >/dev/null || fail "tag add"
pass "UR2.4: add question tag"

# FR3.5 exam gate — SA/cloze must not be exam-eligible
LIST=$(curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth)")
echo "$LIST" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert len(qs)==3
for q in qs:
  if q['question_type'] in ('short_answer','cloze'):
    assert q['exam_eligible'] is False
  else:
    assert q.get('exam_eligible', True) is True
" || fail "exam_eligible flags"
pass "FR3.5: exam_eligible false for short_answer/cloze, true for MC"

# Edit path still works after UI cleanup contract
curl -sf -X PATCH "$API/banks/$BID/questions/${QIDS[1]}" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"accepted_answers":[{"answer_text":"H2O"},{"answer_text":"dihydrogen monoxide"}]}' \
  | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert {o['option_text'] for o in b['answer_options']}=={'H2O','dihydrogen monoxide'}
" || fail "edit accepted answers"
pass "UR2.3: edit accepted answers on short_answer"

# Archive MC then confirm filters
HTTP=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE "$API/banks/$BID/questions/${QIDS[0]}" -H "$(auth)")
[[ "$HTTP" == "204" ]] || fail "archive expected 204 got $HTTP"
ACT=$(curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth)")
ARC=$(curl -sf "$API/banks/$BID/questions?status=archived" -H "$(auth)")
echo "$ACT" | python3 -c "import sys,json; assert all(q['question_id']!=${QIDS[0]} for q in json.load(sys.stdin))"
echo "$ARC" | python3 -c "import sys,json; assert any(q['question_id']==${QIDS[0]} for q in json.load(sys.stdin))"
pass "UR2.2: archive + active/archived filters"

echo -e "${GREEN}All question-bank requirement smoke checks passed.${NC}"
echo "Inspect bank $BID in UI after the layout cleanup."
