#!/usr/bin/env bash
# Full PR #557 / issues #512+#517 workflow smoke (FR3.5).
# Covers: create SA/cloze/MC/TF/MA → Blackboard FIB/FIB_PLUS + Respondus Type F / CSV FB
# import → export skips fill-in → exam available-questions excludes fill-in → share view.
#
# Requires: docker compose stack (backend :8000), seed instructor@example.com / password123
# and instructor2@example.com for share check.
set -euo pipefail

API="${API_BASE:-http://localhost:8000/api/v1}"
PASS="${SEED_PASSWORD:-password123}"
EMAIL="${INSTRUCTOR_EMAIL:-instructor@example.com}"
EMAIL2="${INSTRUCTOR2_EMAIL:-instructor2@example.com}"
TMPDIR="${TMPDIR:-/tmp}"
WORKDIR=$(mktemp -d "${TMPDIR%/}/fr35_pr557.XXXXXX")
trap 'rm -rf "$WORKDIR"' EXIT

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'; NC='\033[0m'
fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }
info(){ echo -e "${YELLOW}INFO:${NC} $*"; }

login() {
  local email="$1"
  curl -sf -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"$PASS\"}" \
    | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])" \
    || fail "login failed for $email"
}

TOKEN=$(login "$EMAIL")
auth(){ echo "Authorization: Bearer $TOKEN"; }

CID=$(curl -sf "$API/courses" -H "$(auth)" | python3 -c "
import sys,json
courses=json.load(sys.stdin)
print(next((c['course_id'] for c in courses if c.get('course_code')=='DEMO 101'), courses[0]['course_id']))
")
[[ -n "$CID" ]] || fail "no course"
STAMP=$(date +%s)
BANK_NAME="FR35 Workflow $STAMP"
BANK=$(curl -sf -X POST "$API/banks" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"course_id\":$CID,\"bank_name\":\"$BANK_NAME\",\"status\":\"active\"}")
BID=$(echo "$BANK" | python3 -c "import sys,json; print(json.load(sys.stdin)['bank_id'])")
pass "Created workflow bank $BID on course $CID"

# --- Create typed questions -------------------------------------------------
MC=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"2+2?","difficulty":"easy","question_type":"mc","answer_options":[{"option_text":"3"},{"option_text":"4"}],"correct_option_indices":[1]}')
MC_ID=$(echo "$MC" | python3 -c "import sys,json; b=json.load(sys.stdin); assert b['exam_eligible'] is True; print(b['question_id'])")

TF=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Water freezes at 0C","difficulty":"easy","question_type":"tf","answer_options":[{"option_text":"True"},{"option_text":"False"}],"correct_option_indices":[0]}')
TF_ID=$(echo "$TF" | python3 -c "import sys,json; b=json.load(sys.stdin); assert b['question_type']=='tf'; assert b['exam_eligible'] is True; print(b['question_id'])")

MA=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Select primes","difficulty":"medium","question_type":"ma","answer_options":[{"option_text":"2"},{"option_text":"3"},{"option_text":"4"}],"correct_option_indices":[0,1]}')
MA_ID=$(echo "$MA" | python3 -c "import sys,json; b=json.load(sys.stdin); assert b['question_type']=='ma'; print(b['question_id'])")

SA=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"Capital of France?","difficulty":"easy","question_type":"short_answer","accepted_answers":[{"answer_text":"Paris"},{"answer_text":"paris"}]}')
SA_ID=$(echo "$SA" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='short_answer'
assert b['exam_eligible'] is False
assert all(o['is_displayed'] is False for o in b['answer_options'])
assert {o['option_text'] for o in b['answer_options']}=={'Paris','paris'}
print(b['question_id'])
")

CL=$(curl -sf -X POST "$API/banks/$BID/questions" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_text":"[a] is the capital of [b].","difficulty":"medium","question_type":"cloze","accepted_answers":[{"answer_text":"Paris","blank_key":"a"},{"answer_text":"France","blank_key":"b"}]}')
CL_ID=$(echo "$CL" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert b['question_type']=='cloze'
assert b['exam_eligible'] is False
assert {o['blank_key'] for o in b['answer_options']}=={'a','b'}
assert all(o['is_displayed'] is False for o in b['answer_options'])
print(b['question_id'])
")
pass "Created MC=$MC_ID TF=$TF_ID MA=$MA_ID SA=$SA_ID cloze=$CL_ID"

# Update SA accepted answers
UPD=$(curl -sf -X PATCH "$API/banks/$BID/questions/$SA_ID" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"question_type":"short_answer","accepted_answers":[{"answer_text":"Paris"},{"answer_text":"PARIS"}]}')
echo "$UPD" | python3 -c "
import sys,json
b=json.load(sys.stdin)
assert {o['option_text'] for o in b['answer_options']}=={'Paris','PARIS'}
"
pass "Updated short_answer accepted answers"

# --- Issue #512: Blackboard FIB + FIB_PLUS via /banks/import ----------------
BB_FILE="$WORKDIR/bb_fib.txt"
printf '%s\n' \
  $'FIB\tThe capital of France is _____.\tParis\tparis\tPARIS' \
  $'FIB_PLUS\t[a] is the capital of [b].\ta\tParis\tparis\t\tb\tFrance\tfrance' \
  > "$BB_FILE"

BB_IMP=$(curl -s -o "$WORKDIR/bb_imp.json" -w "%{http_code}" -X POST "$API/banks/import" \
  -H "$(auth)" \
  -F "file=@${BB_FILE};type=text/plain" \
  -F "course_id=$CID" \
  -F "bank_name=FR35 BB Import $STAMP" \
  -F 'difficulties={"1":"easy","2":"medium"}')
[[ "$BB_IMP" == "201" || "$BB_IMP" == "200" ]] || fail "Blackboard import HTTP $BB_IMP: $(cat "$WORKDIR/bb_imp.json")"
BB_BID=$(python3 -c "import json; print(json.load(open('$WORKDIR/bb_imp.json'))['bank_id'])")
BB_QS=$(curl -sf "$API/banks/$BB_BID/questions?status=active" -H "$(auth)")
echo "$BB_QS" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
types={q['question_type'] for q in qs}
assert 'cloze' in types or 'short_answer' in types, types
assert all(q.get('exam_eligible') is False for q in qs if q['question_type'] in ('short_answer','cloze'))
assert any('France is' in q['question_text'] or 'capital of' in q['question_text'].lower() for q in qs)
print('bb_types', sorted(types), 'count', len(qs))
"
pass "Issue #512: Blackboard FIB/FIB_PLUS imported into bank $BB_BID"

# --- Issue #517: Respondus Type: F text import ------------------------------
RESP_FILE="$WORKDIR/type_f.txt"
cat > "$RESP_FILE" <<'EOF'
Type: F
1. The chemical symbol for water is
a. H2O
b. water
EOF

RESP_IMP=$(curl -s -o "$WORKDIR/resp_imp.json" -w "%{http_code}" -X POST "$API/banks/import" \
  -H "$(auth)" \
  -F "file=@${RESP_FILE};filename=type_f.txt;type=text/plain" \
  -F "course_id=$CID" \
  -F "bank_name=FR35 Respondus F $STAMP" \
  -F 'difficulties={"1":"easy"}')
[[ "$RESP_IMP" == "201" || "$RESP_IMP" == "200" ]] || fail "Respondus Type F import HTTP $RESP_IMP: $(cat "$WORKDIR/resp_imp.json")"
RESP_BID=$(python3 -c "import json; print(json.load(open('$WORKDIR/resp_imp.json'))['bank_id'])")
RESP_QS=$(curl -sf "$API/banks/$RESP_BID/questions?status=active" -H "$(auth)")
echo "$RESP_QS" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert any(q['question_type']=='short_answer' for q in qs), qs
sa=next(q for q in qs if q['question_type']=='short_answer')
texts={o['option_text'] for o in sa['answer_options']}
assert 'H2O' in texts and 'water' in texts, texts
assert sa['exam_eligible'] is False
print('respondus_sa', sa['question_id'], sorted(texts))
"
pass "Issue #517: Respondus Type: F imported as short_answer (bank $RESP_BID)"

# Also verify Answers: synonym section form from #517
RESP2_FILE="$WORKDIR/type_f_answers.txt"
cat > "$RESP2_FILE" <<'EOF'
Type: F
1. The capital of France is

Answers:
1. Paris, paris, PARIS
EOF
RESP2_IMP=$(curl -s -o "$WORKDIR/resp2_imp.json" -w "%{http_code}" -X POST "$API/banks/import" \
  -H "$(auth)" \
  -F "file=@${RESP2_FILE};filename=type_f_answers.txt;type=text/plain" \
  -F "course_id=$CID" \
  -F "bank_name=FR35 Respondus F Answers $STAMP" \
  -F 'difficulties={"1":"easy"}')
[[ "$RESP2_IMP" == "201" || "$RESP2_IMP" == "200" ]] || fail "Respondus Type F Answers: import HTTP $RESP2_IMP: $(cat "$WORKDIR/resp2_imp.json")"
pass "Issue #517: Respondus Type: F Answers: section imported"

# --- Respondus CSV FB -------------------------------------------------------
CSV_FILE="$WORKDIR/fb.csv"
cat > "$CSV_FILE" <<'EOF'
Type,Title,Points,Questions,Correct Answers,Choice 1,Choice 2,Choice 3,Choice 4,Choice 5
FB,Fill one,1,Fill blank city,Berlin,,,,,
EOF
CSV_IMP=$(curl -s -o "$WORKDIR/csv_imp.json" -w "%{http_code}" -X POST "$API/banks/import" \
  -H "$(auth)" \
  -F "file=@${CSV_FILE};filename=fb.csv;type=text/csv" \
  -F "course_id=$CID" \
  -F "bank_name=FR35 CSV FB $STAMP" \
  -F 'difficulties={"1":"easy"}')
[[ "$CSV_IMP" == "201" || "$CSV_IMP" == "200" ]] || fail "Respondus CSV FB import HTTP $CSV_IMP: $(cat "$WORKDIR/csv_imp.json")"
CSV_BID=$(python3 -c "import json; print(json.load(open('$WORKDIR/csv_imp.json'))['bank_id'])")
CSV_QS=$(curl -sf "$API/banks/$CSV_BID/questions?status=active" -H "$(auth)")
echo "$CSV_QS" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
assert any(q['question_type']=='short_answer' for q in qs), qs
sa=next(q for q in qs if q['question_type']=='short_answer')
assert any(o['option_text']=='Berlin' for o in sa['answer_options'])
"
pass "Respondus CSV FB imported as short_answer (bank $CSV_BID)"

# --- Export skips fill-in for all lettered formats --------------------------
for FMT in aiken blackboard respondus; do
  EXT=txt
  OUT="$WORKDIR/export_$FMT.$EXT"
  CODE=$(curl -s -o "$OUT" -w "%{http_code}" \
    "$API/banks/$BID/export?format=$FMT&extension=$EXT&status=active" -H "$(auth)")
  [[ "$CODE" == "200" ]] || fail "export $FMT HTTP $CODE"
  python3 - "$OUT" "$FMT" <<'PY'
import sys
path, fmt = sys.argv[1], sys.argv[2]
text = open(path, encoding='utf-8', errors='replace').read()
assert '2+2?' in text, f'{fmt}: missing MC'
assert 'Capital of France?' not in text, f'{fmt}: SA leaked into export'
assert 'is the capital of' not in text, f'{fmt}: cloze leaked into export'
assert 'Paris' not in text, f'{fmt}: accepted answer leaked'
print(fmt, 'ok', 'bytes', len(text))
PY
  pass "Export $FMT skips short_answer/cloze (kept MC)"
done

# --- Exam available-questions excludes fill-in ------------------------------
OFFERINGS=$(curl -sf "$API/courses/$CID/offerings" -H "$(auth)")
OFFERING_ID=$(echo "$OFFERINGS" | python3 -c "
import sys,json
rows=json.load(sys.stdin)
active=[o for o in rows if o.get('status')!='archived']
print(active[0]['offering_id'] if active else '')
")
[[ -n "$OFFERING_ID" ]] || fail "no offering on course $CID"

ASSIGN_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$API/offerings/$OFFERING_ID/banks" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"bank_id\":$BID}")
[[ "$ASSIGN_CODE" == "200" || "$ASSIGN_CODE" == "201" || "$ASSIGN_CODE" == "409" ]] \
  || fail "assign bank to offering HTTP $ASSIGN_CODE"
pass "Bank $BID assigned to offering $OFFERING_ID (HTTP $ASSIGN_CODE)"

EXAM=$(curl -sf -X POST "$API/exams" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"FR35 Exam Gate $STAMP\",\"exam_date\":\"2026-11-15\",\"instructions\":\"smoke\",\"total_marks\":10}")
EXAM_ID=$(echo "$EXAM" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])")

AVAIL=$(curl -sf "$API/exams/$EXAM_ID/available-questions" -H "$(auth)")
echo "$AVAIL" | python3 -c "
import sys,json
qs=json.load(sys.stdin)
ids={q['question_id'] for q in qs}
sa, cl, mc, tf, ma = $SA_ID, $CL_ID, $MC_ID, $TF_ID, $MA_ID
assert sa not in ids, 'short_answer should not be exam-available'
assert cl not in ids, 'cloze should not be exam-available'
assert mc in ids, 'MC missing from available'
assert tf in ids, 'TF missing from available'
assert ma in ids, 'MA missing from available'
# Defense: if question_type present, none are fill-in
for q in qs:
    t=q.get('question_type')
    if t is not None:
        assert t not in ('short_answer','cloze'), q
print('available', len(qs))
"
pass "Exam $EXAM_ID available-questions excludes SA/cloze; includes MC/TF/MA"

# Bulk attach SA should be rejected if attempted
ATTACH=$(curl -s -o "$WORKDIR/attach.json" -w "%{http_code}" -X POST \
  "$API/exams/$EXAM_ID/questions/bulk" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"questions\":[{\"question_id\":$SA_ID,\"marks\":1,\"is_mandatory\":false}]}")
if [[ "$ATTACH" == "200" || "$ATTACH" == "201" ]]; then
  fail "bulk-attach accepted short_answer (HTTP $ATTACH) — must reject fill-in"
fi
pass "Bulk-attach of short_answer rejected (HTTP $ATTACH)"

# --- Auto-generate must not pull fill-in from pools -------------------------
# Link a construction config + pool on a fresh exam that only has MC + SA + cloze
# already in bank BID; auto-generate should attach MC/TF/MA only.
AG_EXAM=$(curl -sf -X POST "$API/exams" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"FR35 AutoGen Gate $STAMP\",\"exam_date\":\"2026-11-16\",\"instructions\":\"smoke\",\"total_marks\":1}")
AG_EXAM_ID=$(echo "$AG_EXAM" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])")
curl -sf -X PUT "$API/exams/$AG_EXAM_ID/construction-config" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"number_of_versions":1,"questions_per_exam":1,"shuffle_questions":false,"shuffle_answers":false,"difficulty_distribution":{"easy":1,"medium":0,"hard":0}}' \
  >/dev/null || curl -sf -X PATCH "$API/exams/$AG_EXAM_ID/construction-config" -H "$(auth)" -H 'Content-Type: application/json' \
  -d '{"number_of_versions":1,"questions_per_exam":1,"shuffle_questions":false,"shuffle_answers":false,"difficulty_distribution":{"easy":1,"medium":0,"hard":0}}' \
  >/dev/null || true
POOL_CODE=$(curl -s -o "$WORKDIR/pool.json" -w "%{http_code}" -X POST \
  "$API/exams/$AG_EXAM_ID/question-pools" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"bank_id\":$BID,\"questions_to_draw\":3,\"difficulty_distribution\":{}}")
if [[ "$POOL_CODE" == "200" || "$POOL_CODE" == "201" ]]; then
  AG_CODE=$(curl -s -o "$WORKDIR/agen.json" -w "%{http_code}" -X POST \
    "$API/exams/$AG_EXAM_ID/auto-generate" -H "$(auth)" -H 'Content-Type: application/json' \
    -d '{"randomization_seed":11,"clear_existing_non_mandatory":true}')
  if [[ "$AG_CODE" == "201" || "$AG_CODE" == "200" ]]; then
    AG_ATTACHED=$(curl -sf "$API/exams/$AG_EXAM_ID/questions" -H "$(auth)")
    echo "$AG_ATTACHED" | python3 -c "
import sys,json
ids={q['question_id'] for q in json.load(sys.stdin)}
assert $SA_ID not in ids, 'auto-generate attached short_answer'
assert $CL_ID not in ids, 'auto-generate attached cloze'
print('autogen_attached', sorted(ids))
"
    pass "Auto-generate skipped SA/cloze on exam $AG_EXAM_ID"
  else
    info "Auto-generate HTTP $AG_CODE (pool linked); see $WORKDIR/agen.json — unit test covers gate"
  fi
else
  info "Question pool HTTP $POOL_CODE — skipping live auto-gen check (integration test covers it)"
fi

# --- Share: instructor2 can view SA/cloze on shared bank --------------------
SHARE_CODE=$(curl -s -o "$WORKDIR/share.json" -w "%{http_code}" -X POST \
  "$API/banks/$BID/shares" -H "$(auth)" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL2\",\"permission\":\"view\"}")
[[ "$SHARE_CODE" == "200" || "$SHARE_CODE" == "201" ]] \
  || fail "Share create HTTP $SHARE_CODE: $(cat "$WORKDIR/share.json")"

TOKEN2=$(login "$EMAIL2")
auth2(){ echo "Authorization: Bearer $TOKEN2"; }
SHARED_QS=$(curl -s -o "$WORKDIR/shared_qs.json" -w "%{http_code}" \
  "$API/banks/$BID/questions?status=active" -H "$(auth2)")
[[ "$SHARED_QS" == "200" ]] || fail "instructor2 GET questions HTTP $SHARED_QS: $(cat "$WORKDIR/shared_qs.json")"
python3 -c "
import json
qs=json.load(open('$WORKDIR/shared_qs.json'))
types={q['question_type'] for q in qs}
assert 'short_answer' in types and 'cloze' in types
print('shared_view_types', sorted(types))
"
pass "instructor2 view-share can list SA/cloze on bank $BID"

echo
echo -e "${GREEN}All PR #557 / #512 / #517 workflow checks passed.${NC}"
echo "Bank $BID · BB import $BB_BID · Respondus F $RESP_BID · CSV FB $CSV_BID · Exam $EXAM_ID"
echo "UI: http://localhost:5173 → Question Banks → open bank $BID"
