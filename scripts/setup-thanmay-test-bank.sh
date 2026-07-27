#!/usr/bin/env bash
# Create or refresh the "Thanmay Test" bank for manual share-permission testing.
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
PASS="${SEED_PASSWORD:-password123}"

login() {
  curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$PASS\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])"
}

add_question() {
  local token="$1" bank_id="$2" text="$3"
  curl -sf -X POST "$API/banks/$bank_id/questions" \
    -H "Authorization: Bearer $token" \
    -H 'Content-Type: application/json' \
    -d "{
      \"question_text\": \"$text\",
      \"difficulty\": \"easy\",
      \"topic\": \"Thanmay test\",
      \"learning_outcome\": \"UR2.27 permission check\",
      \"status\": \"active\",
      \"answer_options\": [
        {\"option_text\": \"Wrong\"},
        {\"option_text\": \"Correct\"}
      ],
      \"correct_option_indices\": [1]
    }" > /dev/null
}

TOKEN1=$(login "instructor@example.com")
TOKEN2=$(login "instructor2@example.com")
DEMO_COURSE=$(curl -sf "$API/courses" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; cs=json.load(sys.stdin); print(next(c['course_id'] for c in cs if c['course_code']=='DEMO 101'))")

BANK_ID=$(curl -sf "$API/banks/$DEMO_COURSE" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; banks=json.load(sys.stdin); m=[b for b in banks if b['bank_name']=='Thanmay Test']; print(m[0]['bank_id'] if m else '')")

if [[ -z "$BANK_ID" ]]; then
  BANK_ID=$(curl -sf -X POST "$API/banks" -H "Authorization: Bearer $TOKEN1" \
    -H 'Content-Type: application/json' \
    -d "{\"course_id\":$DEMO_COURSE,\"bank_name\":\"Thanmay Test\",\"description\":\"Manual permission test bank\",\"status\":\"active\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])")
  echo "Created Thanmay Test (bank_id=$BANK_ID)"
else
  echo "Found Thanmay Test (bank_id=$BANK_ID)"
fi

COUNT=$(curl -sf "$API/banks/$BANK_ID/questions" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; print(len(json.load(sys.stdin)))")
if [[ "$COUNT" -lt 3 ]]; then
  add_question "$TOKEN1" "$BANK_ID" "Thanmay Test Q1: view share is read-only"
  add_question "$TOKEN1" "$BANK_ID" "Thanmay Test Q2: edit share allows changes"
  add_question "$TOKEN1" "$BANK_ID" "Thanmay Test Q3: only bank creator can share"
  echo "Added questions (now 3)"
else
  echo "Bank already has $COUNT questions"
fi

USER2_ID=$(curl -sf "$API/banks/$BANK_ID/shares" -H "Authorization: Bearer $TOKEN1" \
  | python3 -c "import sys,json; shares=json.load(sys.stdin); print(next((s['user_id'] for s in shares if s['email']=='instructor2@example.com'), ''))" 2>/dev/null || true)

if [[ -z "$USER2_ID" ]]; then
  curl -sf -X POST "$API/banks/$BANK_ID/shares" -H "Authorization: Bearer $TOKEN1" \
    -H 'Content-Type: application/json' \
    -d '{"email":"instructor2@example.com","permission":"view"}' > /dev/null
  echo "Shared with instructor2@example.com (view)"
else
  curl -sf -X PATCH "$API/banks/$BANK_ID/shares/$USER2_ID" -H "Authorization: Bearer $TOKEN1" \
    -H 'Content-Type: application/json' \
    -d '{"permission":"view"}' > /dev/null
  echo "Updated instructor2@example.com share to view"
fi

echo ""
echo "Instructor2 shared-with-me check:"
curl -sf "$API/banks/shared-with-me" -H "Authorization: Bearer $TOKEN2" \
  | python3 -c "import sys,json; banks=json.load(sys.stdin); m=[b for b in banks if b['bank_name']=='Thanmay Test']; print('FOUND' if m else 'MISSING', m[0] if m else '')"

echo ""
echo "Test in UI:"
echo "  Instructor1: http://localhost:5173 → Question Banks → Thanmay Test → Share"
echo "  Instructor2: http://localhost:5173 → Shared With Me → Thanmay Test"
echo "  Use instructor2@example.com (NOT @gmail.com)"
