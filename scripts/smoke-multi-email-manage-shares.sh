#!/usr/bin/env bash
# Multi-email share + revoke smoke for Manage Shares / UR2.27.
# Emails: instructor@example.com (owner), instructor2, instructor3, alex.rivera@ubco.ca
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
PASS="${SMOKE_PASS:-password123}"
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

T1=$(login instructor@example.com)
T2=$(login instructor2@example.com)
T3=$(login instructor3@example.com)
T4=$(login alex.rivera@ubco.ca)
pass "Logged in 4 accounts"

CID=$(curl -sf "$API/courses" -H "$(auth "$T1")" | python3 -c "
import sys,json
print(next(c['course_id'] for c in json.load(sys.stdin) if c.get('course_code')=='DEMO 101'))
")
BANK=$(curl -sf -X POST "$API/banks" -H "$(auth "$T1")" -H 'Content-Type: application/json' \
  -d "{\"course_id\":$CID,\"bank_name\":\"Multi Email Manage $(date +%s)\",\"status\":\"active\"}")
BID=$(echo "$BANK" | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])")
pass "Owner created bank $BID"

for email in instructor2@example.com instructor3@example.com alex.rivera@ubco.ca; do
  CODE=$(curl -s -o /tmp/me_share.json -w "%{http_code}" -X POST "$API/banks/$BID/shares" \
    -H "$(auth "$T1")" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"permission\":\"view\"}")
  [[ "$CODE" == "201" || "$CODE" == "200" ]] || fail "share $email failed $CODE $(cat /tmp/me_share.json)"
done
pass "Shared view with instructor2, instructor3, alex.rivera@ubco.ca"

for token_email in "T2:instructor2@example.com" "T3:instructor3@example.com" "T4:alex.rivera@ubco.ca"; do
  label="${token_email#*:}"
  tok_name="${token_email%%:*}"
  tok="${!tok_name}"
  curl -sf "$API/banks/shared-with-me" -H "$(auth "$tok")" | BID="$BID" EMAIL="$label" python3 -c "
import sys,json,os
banks=json.load(sys.stdin)
bid=int(os.environ['BID'])
match=next(b for b in banks if b['bank_id']==bid)
assert match.get('permission')=='view' or match.get('can_edit') is False
print('ok', os.environ['EMAIL'])
" || fail "$label missing from shared-with-me"
done
pass "All three recipients see bank as view-only"

SHARES=$(curl -sf "$API/banks/$BID/shares" -H "$(auth "$T1")")
echo "$SHARES" | python3 -c "
import sys,json
emails={s['email'] for s in json.load(sys.stdin)}
assert emails=={'instructor2@example.com','instructor3@example.com','alex.rivera@ubco.ca'}
"
I2=$(echo "$SHARES" | python3 -c "import sys,json; print(next(s['user_id'] for s in json.load(sys.stdin) if s['email']=='instructor2@example.com'))")
I3=$(echo "$SHARES" | python3 -c "import sys,json; print(next(s['user_id'] for s in json.load(sys.stdin) if s['email']=='instructor3@example.com'))")
pass "Owner share list has exactly 3 emails"

# Revoke instructor2
curl -sf -X DELETE "$API/banks/$BID/shares/$I2" -H "$(auth "$T1")" >/dev/null
curl -sf "$API/banks/shared-with-me" -H "$(auth "$T2")" | BID="$BID" python3 -c "
import sys,json,os
assert all(b['bank_id']!=int(os.environ['BID']) for b in json.load(sys.stdin))
"
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$API/banks/detail/$BID" -H "$(auth "$T2")")
[[ "$CODE" == "404" ]] || fail "instructor2 detail after revoke should 404 got $CODE"
pass "Revoked instructor2@example.com — access gone"

# Remaining recipients still have access
curl -sf "$API/banks/shared-with-me" -H "$(auth "$T3")" | BID="$BID" python3 -c "
import sys,json,os
assert any(b['bank_id']==int(os.environ['BID']) for b in json.load(sys.stdin))
"
curl -sf "$API/banks/shared-with-me" -H "$(auth "$T4")" | BID="$BID" python3 -c "
import sys,json,os
assert any(b['bank_id']==int(os.environ['BID']) for b in json.load(sys.stdin))
"
pass "instructor3 + alex still have access after partial revoke"

# Revoke remaining
curl -sf -X DELETE "$API/banks/$BID/shares/$I3" -H "$(auth "$T1")" >/dev/null
ALEX=$(curl -sf "$API/banks/$BID/shares" -H "$(auth "$T1")" | python3 -c "
import sys,json
print(next(s['user_id'] for s in json.load(sys.stdin) if s['email']=='alex.rivera@ubco.ca'))
")
curl -sf -X DELETE "$API/banks/$BID/shares/$ALEX" -H "$(auth "$T1")" >/dev/null
LEFT=$(curl -sf "$API/banks/$BID/shares" -H "$(auth "$T1")")
echo "$LEFT" | python3 -c "import sys,json; assert json.load(sys.stdin)==[]"
pass "Revoked all recipients — owner share list empty"

echo -e "${GREEN}All multi-email manage/revoke checks passed.${NC}"
echo "UI: Question Banks → Manage Shares → Manage access (bank $BID)"
