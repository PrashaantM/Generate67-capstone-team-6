#!/usr/bin/env bash
# FR3.5 smoke: create short_answer + cloze, verify exam gate.
set -euo pipefail
API="${API_BASE:-http://localhost:8000/api/v1}"
PASS=password123
EMAIL=instructor@example.com
RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'
fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }

TOKEN=$(curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login failed"
auth(){ echo "Authorization: Bearer $TOKEN"; }

CID=$(curl -sf "$API/courses" -H "$(auth)" | python3 -c "
import sys,json
print(next(c['course_id'] for c in json.load(sys.stdin) if c.get('course_code')=='DEMO 101'))
")
BANK=$(curl -sf -X POST "$API/banks" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"course_id\":$CID,\"bank_name\":\"FR35 SA Cloze $(date +%s)\",\"status\":\"active\"}")
BID=$(echo "$BANK" | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])")
pass "Created bank $BID"

SA=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Capital of France?","difficulty":"easy","question_type":"short_answer","accepted_answers":[{"answer_text":"Paris"},{"answer_text":"paris"}]}')
echo "$SA" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='short_answer'
assert b['exam_eligible'] is False
assert all(o['is_displayed'] is False for o in b['answer_options'])
print('sa_id', b['question_id'])
"
pass "short_answer created with hidden accepted answers"

CL=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"[a] capital of [b]","difficulty":"medium","question_type":"cloze","accepted_answers":[{"answer_text":"Paris","blank_key":"a"},{"answer_text":"France","blank_key":"b"}]}')
echo "$CL" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='cloze'
assert {o['blank_key'] for o in b['answer_options']}=={'a','b'}
"
pass "cloze created with blank keys"

LIST=$(curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth)")
echo "$LIST" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
types={q['question_type'] for q in qs}
assert 'short_answer' in types and 'cloze' in types
assert all(q.get('exam_eligible') is False for q in qs if q['question_type'] in ('short_answer','cloze'))
"
pass "list returns question_type + exam_eligible=false"

# Blackboard FIB import creates a new bank via /banks/import (overview path).
FIB=$'FIB\tThe capital of France is _____.\tParis\tparis\n'
IMP_CODE=$(curl -s -o /tmp/fr35_imp.json -w "%{http_code}" -X POST "$API/banks/import" \
  -H "$(auth)" \
  -F "file=@-;filename=fib.txt;type=text/plain" \
  -F "course_id=$CID" \
  -F "bank_name=FR35 FIB Smoke $(date +%s)" \
  -F 'difficulties={"1":"easy"}' <<< "$FIB")
[[ "$IMP_CODE" == "201" || "$IMP_CODE" == "200" ]] || fail "Blackboard FIB /banks/import HTTP $IMP_CODE: $(cat /tmp/fr35_imp.json)"
python3 -c "
import json
body=json.load(open('/tmp/fr35_imp.json'))
assert body.get('added', 0) >= 1 or body.get('bank_id'), body
print('imported_bank', body.get('bank_id'), 'added', body.get('added'))
"
pass "Blackboard FIB import HTTP $IMP_CODE"

echo -e "${GREEN}All FR3.5 smoke checks passed.${NC}"
echo "UI: http://localhost:5173 → Question Banks → bank $BID → New Question → Short answer / Cloze"
