#!/usr/bin/env bash
# Multi-bank question bank smoke (UR2.2 / UR2.3 / FR3.5).
# Creates several banks, mixes MC + short_answer + cloze, edits, tags, archives.
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
EMAIL="${SMOKE_EMAIL:-instructor@example.com}"
PASS="${SMOKE_PASS:-password123}"
STAMP="$(date +%s)"
RED='\033[0;31m'; GREEN='\033[0;32m'; CYAN='\033[0;36m'; NC='\033[0m'

fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }
info(){ echo -e "${CYAN}INFO:${NC} $*"; }

TOKEN=$(curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login failed for $EMAIL"
auth(){ echo "Authorization: Bearer $TOKEN"; }

CID=$(curl -sf "$API/courses" -H "$(auth)" | python3 -c "
import sys,json
courses=json.load(sys.stdin)
demo=next((c for c in courses if c.get('course_code')=='DEMO 101'), None)
if not demo:
  demo=next((c for c in courses if c.get('status')=='active'), None)
assert demo, 'no active course found'
print(demo['course_id'])
") || fail "could not resolve a course"
info "Using course_id=$CID"

create_bank() {
  local name="$1"
  curl -sf -X POST "$API/banks" -H "$(auth)" -H 'Content-Type: application/json' \
    -d "{\"course_id\":$CID,\"bank_name\":$(python3 -c "import json; print(json.dumps('$name'))"),\"status\":\"active\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])"
}

BANK_A=$(create_bank "Smoke Bank A $STAMP") || fail "create bank A"
BANK_B=$(create_bank "Smoke Bank B $STAMP") || fail "create bank B"
BANK_C=$(create_bank "Smoke Bank C $STAMP") || fail "create bank C"
pass "Created banks A=$BANK_A B=$BANK_B C=$BANK_C"

# --- Bank A: MC + multi-correct ---
MC_A=$(curl -sf -X POST "$API/banks/$BANK_A/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"2+2?","difficulty":"easy","topic":"Arithmetic","learning_outcome":"Add","question_type":"mc","answer_options":[{"option_text":"3"},{"option_text":"4"},{"option_text":"5"}],"correct_option_indices":[1]}')
Q_MC_A=$(echo "$MC_A" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type'] in ('mc','ma')
assert b.get('exam_eligible', True) is True
assert any(o['is_correct'] for o in b['answer_options'])
print(b['question_id'])
") || fail "MC create on bank A"
pass "Bank A: MC question $Q_MC_A (exam_eligible)"

# --- Bank A: short answer ---
SA_A=$(curl -sf -X POST "$API/banks/$BANK_A/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Capital of France?","difficulty":"easy","question_type":"short_answer","accepted_answers":[{"answer_text":"Paris"},{"answer_text":"paris"}]}')
Q_SA_A=$(echo "$SA_A" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='short_answer'
assert b['exam_eligible'] is False
assert all(o['is_displayed'] is False for o in b['answer_options'])
print(b['question_id'])
") || fail "short_answer create on bank A"
pass "Bank A: short_answer $Q_SA_A (hidden accepted answers)"

# --- Bank B: cloze + MC ---
CL_B=$(curl -sf -X POST "$API/banks/$BANK_B/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"[a] is capital of [b]","difficulty":"medium","question_type":"cloze","accepted_answers":[{"answer_text":"Paris","blank_key":"a"},{"answer_text":"France","blank_key":"b"}]}')
Q_CL_B=$(echo "$CL_B" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='cloze'
assert {o['blank_key'] for o in b['answer_options']}=={'a','b'}
assert b['exam_eligible'] is False
print(b['question_id'])
") || fail "cloze create on bank B"
pass "Bank B: cloze $Q_CL_B"

MC_B=$(curl -sf -X POST "$API/banks/$BANK_B/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"True or False: water is H2O","difficulty":"easy","question_type":"mc","answer_options":[{"option_text":"True"},{"option_text":"False"}],"correct_option_indices":[0]}')
Q_MC_B=$(echo "$MC_B" | python3 -c "import sys,json; print(json.load(sys.stdin)['question_id'])") \
  || fail "MC create on bank B"
pass "Bank B: MC $Q_MC_B"

# --- Bank C: another short answer (isolation check) ---
SA_C=$(curl -sf -X POST "$API/banks/$BANK_C/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Chemical symbol for gold?","difficulty":"hard","question_type":"short_answer","accepted_answers":[{"answer_text":"Au"}]}')
Q_SA_C=$(echo "$SA_C" | python3 -c "import sys,json; print(json.load(sys.stdin)['question_id'])") \
  || fail "short_answer create on bank C"
pass "Bank C: short_answer $Q_SA_C"

# --- Edit short answer on bank A (UR2.3 update) ---
UPD=$(curl -sf -X PATCH "$API/banks/$BANK_A/questions/$Q_SA_A" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Capital of France (updated)?","accepted_answers":[{"answer_text":"Paris"},{"answer_text":"paris"},{"answer_text":"PARIS"}]}')
echo "$UPD" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='short_answer'
assert b['exam_eligible'] is False
texts={o['option_text'] for o in b['answer_options']}
assert texts=={'Paris','paris','PARIS'}
assert all(o['is_displayed'] is False for o in b['answer_options'])
" || fail "edit short_answer on bank A"
pass "Bank A: edited short_answer accepted answers"

# --- Edit MC on bank A ---
UPD_MC=$(curl -sf -X PATCH "$API/banks/$BANK_A/questions/$Q_MC_A" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"topic":"Basic Math","answer_options":[{"option_text":"Three"},{"option_text":"Four"},{"option_text":"Five"}],"correct_option_indices":[1]}')
echo "$UPD_MC" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['topic']=='Basic Math'
assert any(o['is_correct'] and o['option_text']=='Four' for o in b['answer_options'])
" || fail "edit MC on bank A"
pass "Bank A: edited MC options/topic"

# --- Tags (UR2.4 / FR3.x tagging) ---
TAGS=$(curl -sf -X POST "$API/banks/$BANK_A/questions/$Q_MC_A/tags" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"tag":"smoke-a"}')
echo "$TAGS" | python3 -c "
import sys,json
tags=json.load(sys.stdin)
assert 'smoke-a' in tags
" || fail "add tag"
pass "Bank A: tagged MC with smoke-a"

FILTERED=$(curl -sf "$API/banks/$BANK_A/questions?status=active&tag=smoke-a" -H "$(auth)")
echo "$FILTERED" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert len(qs)>=1
assert all('smoke-a' in (q.get('tags') or []) for q in qs)
" || fail "list by tag"
pass "Bank A: list filter by tag works"

# --- Isolation: bank C must not see bank A questions ---
LIST_C=$(curl -sf "$API/banks/$BANK_C/questions?status=active" -H "$(auth)")
echo "$LIST_C" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
ids={q['question_id'] for q in qs}
assert $Q_MC_A not in ids
assert $Q_SA_A not in ids
assert $Q_SA_C in ids
assert len(qs)==1
" || fail "bank isolation"
pass "Banks are isolated (C only has its own question)"

# --- List each bank shape ---
for BID_LABEL in "A:$BANK_A" "B:$BANK_B" "C:$BANK_C"; do
  LABEL="${BID_LABEL%%:*}"
  BID="${BID_LABEL##*:}"
  curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth)" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
types=sorted({q['question_type'] for q in qs})
print('bank_$LABEL', 'count', len(qs), 'types', ','.join(types))
for q in qs:
  if q['question_type'] in ('short_answer','cloze'):
    assert q.get('exam_eligible') is False, q
  else:
    assert q.get('exam_eligible', True) is True, q
"
done
pass "Per-bank list shapes + exam_eligible flags OK"

# --- Archive + activate cycle on bank A SA ---
curl -sf -o /dev/null -w "%{http_code}" -X DELETE "$API/banks/$BANK_A/questions/$Q_SA_A" -H "$(auth)" \
  | python3 -c "import sys; c=sys.stdin.read().strip(); assert c=='204', c" \
  || fail "archive short_answer"
ARCHIVED=$(curl -sf "$API/banks/$BANK_A/questions?status=archived" -H "$(auth)")
echo "$ARCHIVED" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert any(q['question_id']==$Q_SA_A for q in qs)
" || fail "list archived"
pass "Bank A: archived short_answer appears under status=archived"

curl -sf -X PATCH "$API/banks/$BANK_A/questions/$Q_SA_A" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"status":"active"}' >/dev/null || fail "unarchive"
ACTIVE=$(curl -sf "$API/banks/$BANK_A/questions?status=active" -H "$(auth)")
echo "$ACTIVE" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert any(q['question_id']==$Q_SA_A for q in qs)
" || fail "reactivated not listed"
pass "Bank A: reactivated short_answer"

# --- Bank detail endpoints ---
for BID in "$BANK_A" "$BANK_B" "$BANK_C"; do
  DETAIL=$(curl -sf "$API/banks/detail/$BID" -H "$(auth)")
  echo "$DETAIL" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['bank_id']==$BID
assert b.get('status')=='active'
assert int(b.get('question_count') or 0) >= 1
"
done
pass "Bank detail endpoints return counts for A/B/C"

echo -e "${GREEN}All multi-bank QB smoke checks passed.${NC}"
echo "UI banks to inspect:"
echo "  http://localhost:5173 → bank $BANK_A (MC + short_answer)"
echo "  http://localhost:5173 → bank $BANK_B (cloze + MC)"
echo "  http://localhost:5173 → bank $BANK_C (short_answer only)"
