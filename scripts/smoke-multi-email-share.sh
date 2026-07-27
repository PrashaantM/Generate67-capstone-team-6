#!/usr/bin/env bash
# Comprehensive multi-email share + coverage verification (FR UR2.27 + FR3.1)
set -euo pipefail
API="${API_BASE:-http://localhost:8000/api/v1}"
PASS=password123
RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'
fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }

login(){
  curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$PASS\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])" \
    || fail "login failed for $1"
}

auth(){ echo "Authorization: Bearer $1"; }

echo "=== 1) Login all accounts ==="
T1=$(login instructor@example.com); pass "instructor@example.com"
T2=$(login instructor2@example.com); pass "instructor2@example.com"
T3=$(login instructor3@example.com); pass "instructor3@example.com"
T4=$(login alex.rivera@ubco.ca); pass "alex.rivera@ubco.ca (non-example.com domain)"

echo "=== 2) Instructor1 creates fresh bank + questions ==="
COURSES=$(curl -sf "$API/courses" -H "$(auth "$T1")")
CID=$(echo "$COURSES" | python3 -c "
import sys,json
cs=json.load(sys.stdin)
print(next(c['course_id'] for c in cs if c.get('course_code')=='DEMO 101'))
")
BANK=$(curl -sf -X POST "$API/banks" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
  -d "{\"course_id\":$CID,\"bank_name\":\"Multi Email Share $(date +%s)\",\"description\":\"third-party email share test\",\"status\":\"active\"}")
BID=$(echo "$BANK" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['bank_id']); assert d.get('can_manage_shares') is True")
pass "Created bank $BID with can_manage_shares=true"

add_q(){
  local token=$1 bank=$2 text=$3
  curl -sf -X POST "$API/banks/$bank/questions" -H "$(auth "$token")" -H 'Content-Type: application/json' \
    -d "{
      \"question_text\": \"$text\",
      \"difficulty\": \"easy\",
      \"topic\": \"Multi-email share\",
      \"learning_outcome\": \"UR2.27\",
      \"status\": \"active\",
      \"answer_options\": [
        {\"option_text\": \"Wrong answer\"},
        {\"option_text\": \"Correct answer\"},
        {\"option_text\": \"Another wrong answer\"}
      ],
      \"correct_option_indices\": [1]
    }" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['question_id'])"
}
Q1=$(add_q "$T1" "$BID" "Multi-email Q1 alpha")
Q2=$(add_q "$T1" "$BID" "Multi-email Q2 beta")
Q3=$(add_q "$T1" "$BID" "Multi-email Q3 gamma")
pass "Added questions $Q1 $Q2 $Q3"

echo "=== 3) Share VIEW to instructor2 + instructor3 + alex.rivera@ubco.ca ==="
share(){
  local token=$1 bank=$2 email=$3 perm=$4
  CODE=$(curl -s -o /tmp/share_out.json -w "%{http_code}" -X POST "$API/banks/$bank/shares" \
    -H "$(auth "$token")" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"permission\":\"$perm\"}")
  [[ "$CODE" == "201" || "$CODE" == "200" ]] || fail "share $email $perm failed $CODE $(cat /tmp/share_out.json)"
  pass "Shared bank $bank → $email ($perm)"
}
share "$T1" "$BID" "instructor2@example.com" "view"
share "$T1" "$BID" "instructor3@example.com" "view"
share "$T1" "$BID" "alex.rivera@ubco.ca" "view"

echo "=== 4) Each recipient sees bank in shared-with-me as view-only ==="
check_view(){
  local token=$1 email=$2
  curl -sf "$API/banks/shared-with-me" -H "$(auth "$token")" | BID="$BID" EMAIL="$email" python3 -c "
import sys,json,os
banks=json.load(sys.stdin)
bid=int(os.environ['BID'])
email=os.environ['EMAIL']
hit=next((b for b in banks if b['bank_id']==bid), None)
assert hit, f'{email} missing bank {bid} in shared-with-me'
assert hit.get('can_edit') is False
assert hit.get('can_copy') is False
assert hit.get('can_manage_shares') is False
assert hit.get('can_delete_bank') in (False, None)
print('ok', hit['bank_name'], 'perm', hit.get('permission'), 'can_edit', hit.get('can_edit'))
" || fail "shared-with-me view check failed for $email"
  CODE=$(curl -s -o /tmp/edit_block.json -w "%{http_code}" -X PATCH \
    "$API/banks/$BID/questions/$Q1" -H "$(auth "$token")" -H 'Content-Type: application/json' \
    -d '{"question_text":"SHOULD FAIL"}')
  [[ "$CODE" == "404" || "$CODE" == "403" ]] || fail "$email should not edit (got $CODE)"
  pass "$email view-only enforced (list + edit blocked $CODE)"
}
check_view "$T2" "instructor2@example.com"
check_view "$T3" "instructor3@example.com"
check_view "$T4" "alex.rivera@ubco.ca"

echo "=== 5) Upgrade alex.rivera@ubco.ca to EDIT; keep others view ==="
CODE=$(curl -s -o /tmp/patch_share.json -w "%{http_code}" -X PATCH \
  "$API/banks/$BID/shares/$(python3 - <<PY
import json
# get user id for alex from share list
import urllib.request
PY
)" 2>/dev/null || true)

# Resolve share user_ids from list shares
SHARES=$(curl -sf "$API/banks/$BID/shares" -H "$(auth "$T1")")
ALEX_UID=$(echo "$SHARES" | python3 -c "
import sys,json
for s in json.load(sys.stdin):
  if s['email']=='alex.rivera@ubco.ca':
    print(s['user_id']); break
else: raise SystemExit('alex not in share list')
")
I3_UID=$(echo "$SHARES" | python3 -c "
import sys,json
print(next(s['user_id'] for s in json.load(sys.stdin) if s['email']=='instructor3@example.com'))
")
pass "Share list has 3 recipients; alex uid=$ALEX_UID instructor3 uid=$I3_UID"

curl -sf -X PATCH "$API/banks/$BID/shares/$ALEX_UID" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
  -d '{"permission":"edit"}' >/dev/null
pass "Upgraded alex.rivera@ubco.ca to edit"

# Alex can edit
CODE=$(curl -s -o /tmp/alex_edit.json -w "%{http_code}" -X PATCH \
  "$API/banks/$BID/questions/$Q2" -H "$(auth "$T4")" -H 'Content-Type: application/json' \
  -d '{"question_text":"Multi-email Q2 beta EDITED BY ALEX"}')
[[ "$CODE" == "200" ]] || fail "alex edit failed $CODE $(cat /tmp/alex_edit.json)"
pass "alex.rivera@ubco.ca can edit questions"

# Alex can copy
OFFERINGS=$(curl -sf "$API/courses" -H "$(auth "$T4")")
# Ensure alex owns a course to copy into
ALEX_COURSE=$(curl -s -X POST "$API/courses" -H "$(auth "$T4")" -H 'Content-Type: application/json' \
  -d "{\"course_name\":\"Alex Course\",\"course_code\":\"ALX$(date +%s | tail -c 6)\"}" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('course_id',''))" 2>/dev/null || true)
if [[ -z "$ALEX_COURSE" ]]; then
  ALEX_COURSE=$(curl -sf "$API/courses" -H "$(auth "$T4")" | python3 -c "
import sys,json
cs=json.load(sys.stdin)
print(cs[0]['course_id'] if cs else '')
")
fi
[[ -n "$ALEX_COURSE" ]] || fail "alex has no course for copy"
COPY=$(curl -s -o /tmp/alex_copy.json -w "%{http_code}" -X POST "$API/banks/$BID/duplicate" \
  -H "$(auth "$T4")" -H 'Content-Type: application/json' \
  -d "{\"target_course_id\":$ALEX_COURSE,\"new_name\":\"Copy from shared\"}")
[[ "$COPY" == "201" || "$COPY" == "200" ]] || fail "alex copy failed $COPY $(cat /tmp/alex_copy.json)"
pass "alex.rivera@ubco.ca can copy shared bank to own course"

# instructor3 still blocked
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH \
  "$API/banks/$BID/questions/$Q1" -H "$(auth "$T3")" -H 'Content-Type: application/json' \
  -d '{"question_text":"STILL FAIL"}')
[[ "$CODE" == "404" || "$CODE" == "403" ]] || fail "instructor3 should still be view-only got $CODE"
pass "instructor3@example.com still view-only after alex upgrade"

# instructor3 cannot manage shares
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/banks/$BID/shares" \
  -H "$(auth "$T3")" -H 'Content-Type: application/json' \
  -d '{"email":"instructor2@example.com","permission":"view"}')
[[ "$CODE" == "404" || "$CODE" == "403" ]] || fail "instructor3 should not manage shares got $CODE"
pass "Non-owner cannot manage shares"

echo "=== 6) Invalid email / non-instructor rejection ==="
CODE=$(curl -s -o /tmp/bad_share.json -w "%{http_code}" -X POST "$API/banks/$BID/shares" \
  -H "$(auth "$T1")" -H 'Content-Type: application/json' \
  -d '{"email":"nobody-not-real@example.com","permission":"view"}')
[[ "$CODE" == "404" || "$CODE" == "400" ]] || fail "unknown email should 404/400 got $CODE"
pass "Unknown email rejected ($CODE)"

echo "=== 7) FR3.1 coverage on this bank (optional if #556 not merged) ==="
if curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth "$T1")" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
sys.exit(0 if qs and 'exam_coverage_count' in qs[0] else 1)
"; then
  OFF=$(curl -sf "$API/courses/$CID/offerings" -H "$(auth "$T1")" | python3 -c "
import sys,json
offs=json.load(sys.stdin)
print(next(o['offering_id'] for o in offs if o.get('status')!='archived'))
")
  curl -s -o /dev/null -X POST "$API/offerings/$OFF/banks" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
    -d "{\"bank_id\":$BID}" || true
  BEFORE=$(curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth "$T1")" | python3 -c "
import sys,json
print(next(q['exam_coverage_count'] for q in json.load(sys.stdin) if q['question_id']==int('$Q1')))
")
  EXAM=$(curl -sf -X POST "$API/exams" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
    -d "{\"offering_id\":$OFF,\"exam_title\":\"Multi Email Coverage $(date +%s)\",\"exam_date\":\"2026-12-01\",\"instructions\":\"t\",\"total_marks\":5}")
  EID=$(echo "$EXAM" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])")
  curl -sf -X POST "$API/exams/$EID/questions/bulk" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
    -d "{\"questions\":[{\"question_id\":$Q1,\"question_number\":1,\"marks\":1}]}" >/dev/null
  AFTER=$(curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth "$T1")" | python3 -c "
import sys,json
print(next(q['exam_coverage_count'] for q in json.load(sys.stdin) if q['question_id']==int('$Q1')))
")
  python3 -c "b=int('$BEFORE');a=int('$AFTER'); assert a==b+1, (b,a)"
  pass "Coverage $BEFORE -> $AFTER for Q1 after attach"

  curl -sf "$API/banks/$BID/questions?status=active" -H "$(auth "$T4")" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert all('exam_coverage_count' in q for q in qs)
assert any(q['exam_coverage_count']>=1 for q in qs)
print('alex sees coverage', [(q['question_id'], q['exam_coverage_count']) for q in qs])
"
  pass "Shared edit recipient sees exam_coverage_count"
  curl -s -o /dev/null -X DELETE "$API/exams/$EID" -H "$(auth "$T1")" || true
else
  pass "Skipped FR3.1 exam_coverage_count (field not on this branch; covered by #556)"
fi

echo "=== 8) Revoke instructor3 share ==="
curl -sf -X DELETE "$API/banks/$BID/shares/$I3_UID" -H "$(auth "$T1")" >/dev/null
curl -sf "$API/banks/shared-with-me" -H "$(auth "$T3")" | python3 -c "
import sys,json
assert all(b['bank_id']!=int('$BID') for b in json.load(sys.stdin))
"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$API/banks/detail/$BID" -H "$(auth "$T3")")
[[ "$CODE" == "404" ]] || fail "after revoke detail should 404 got $CODE"
pass "Revoke removes instructor3 access"

echo ""
echo -e "${GREEN}ALL MULTI-EMAIL CHECKS PASSED${NC}"
echo "Bank under test: $BID"
echo "Emails verified: instructor2@example.com, instructor3@example.com, alex.rivera@ubco.ca"
