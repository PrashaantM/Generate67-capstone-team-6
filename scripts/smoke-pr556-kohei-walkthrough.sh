#!/usr/bin/env bash
# Deep walkthrough for Kohei's #556 review points.
# Goes step-by-step through live API + served frontend module + tests,
# logging every intermediate state so a human can see exactly what happens.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="${API_BASE:-http://localhost:8000/api/v1}"
UI="${UI_BASE:-http://localhost:5173}"
PASS="${SEED_PASSWORD:-password123}"
EMAIL="${INSTRUCTOR_EMAIL:-instructor@example.com}"
LOG_DIR="${LOG_DIR:-$ROOT/scripts/logs}"
STAMP="$(date +%Y%m%d-%H%M%S)"
LOG="$LOG_DIR/pr556-kohei-walkthrough-${STAMP}.log"
mkdir -p "$LOG_DIR"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'; CYAN='\033[0;36m'; NC='\033[0m'
section() { echo -e "\n${CYAN}======== $* ========${NC}" | tee -a "$LOG"; }
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }
pass() { echo -e "${GREEN}PASS:${NC} $*" | tee -a "$LOG"; }
warn() { echo -e "${YELLOW}WARN:${NC} $*" | tee -a "$LOG"; }
fail() { echo -e "${RED}FAIL:${NC} $*" | tee -a "$LOG" >&2; exit 1; }

CREATED_EXAM=""
cleanup() {
  if [[ -n "${CREATED_EXAM:-}" ]]; then
    log "trap cleanup exam_id=$CREATED_EXAM"
    curl -s -o /tmp/pr556_w_del.json -w "%{http_code}" \
      -X DELETE "$API/exams/$CREATED_EXAM" -H "$AUTH" >/tmp/pr556_w_del.code || true
    log "cleanup http=$(cat /tmp/pr556_w_del.code 2>/dev/null || echo '?')"
  fi
}
trap cleanup EXIT

section "0. Environment"
log "log=$LOG"
log "api=$API ui=$UI email=$EMAIL"
log "cwd=$ROOT branch=$(git -C "$ROOT" branch --show-current)"
log "backend health=$(curl -sf http://localhost:8000/health || echo DOWN)"
log "frontend root http=$(curl -s -o /dev/null -w '%{http_code}' "$UI/" || echo DOWN)"

section "1. Kohei point A — code must filter is_excluded"
FILTER=$(python3 - <<'PY'
from pathlib import Path
import re
t = Path("backend/app/routers/questions.py").read_text()
m = re.search(r"COUNT\(DISTINCT eq\.exam_id\) FILTER \((.*?)\) AS exam_coverage_count", t, re.S)
print(m.group(1).strip() if m else "")
PY
)
log "FILTER clause from host source:"
echo "$FILTER" | tee -a "$LOG"
echo "$FILTER" | grep -q 'is_excluded = FALSE' || fail "host source missing is_excluded filter"
pass "host source has AND eq.is_excluded = FALSE"

LIVE_FILTER=$(docker compose exec -T backend python - <<'PY'
from pathlib import Path
import re
t = Path("/app/app/routers/questions.py").read_text()
m = re.search(r"COUNT\(DISTINCT eq\.exam_id\) FILTER \((.*?)\) AS exam_coverage_count", t, re.S)
print(m.group(1).strip() if m else "")
PY
)
log "FILTER clause from LIVE container volume:"
echo "$LIVE_FILTER" | tee -a "$LOG"
echo "$LIVE_FILTER" | grep -q 'is_excluded = FALSE' || fail "live backend missing is_excluded filter"
pass "live backend volume matches host (is_excluded filtered)"

section "2. Kohei point B — Exam usage must be its own column"
python3 - <<'PY' | tee -a "$LOG"
from pathlib import Path
import re, sys
text = Path("frontend/src/pages/QuestionBankDetailPage.jsx").read_text()

status_own = bool(re.search(
    r"<td>\s*<StatusBadge status=\{question\.status\} />\s*</td>",
    text,
))
coverage_own = bool(re.search(
    r'<td className=\{styles\.coverageCell\}>\s*'
    r'\{question\.exam_coverage_count > 0 \?',
    text,
))
# Old buggy pattern: StatusBadge and exam_coverage_count inside the SAME <td>
old_nested = bool(re.search(
    r"<td>\s*<StatusBadge status=\{question\.status\} />\s*"
    r"\{question\.exam_coverage_count",
    text,
))
checks = {
  "has Exam usage header": "Exam usage" in text,
  "StatusBadge alone in its own <td>": status_own,
  "coverage in its own coverageCell <td>": coverage_own,
  "OLD nested-under-Status pattern gone": not old_nested,
}
for k, v in checks.items():
    print(f"  {k}: {v}")
if not all(checks.values()):
    raise SystemExit(1)
print("UI structural checks OK")
PY
pass "UI source: Status and Exam usage are separate cells"

# Confirm Vite is serving the updated module (not a stale build)
MOD_URL=$(curl -sf "$UI/src/pages/QuestionBankDetailPage.jsx" | head -c 20 || true)
if curl -sf "$UI/src/pages/QuestionBankDetailPage.jsx" -o /tmp/pr556_served_detail.jsx; then
  log "fetched Vite-transformed module ($(wc -c </tmp/pr556_served_detail.jsx) bytes)"
  grep -q 'Exam usage' /tmp/pr556_served_detail.jsx \
    && pass "served frontend module contains 'Exam usage'" \
    || fail "served frontend module MISSING 'Exam usage' — Vite may be stale"
  grep -q 'coverageCell' /tmp/pr556_served_detail.jsx \
    && pass "served frontend module contains coverageCell" \
    || fail "served frontend module MISSING coverageCell"
  # Ensure old nested-under-Status pattern is gone in served output
  if python3 - <<'PY'
from pathlib import Path
import re
t = Path('/tmp/pr556_served_detail.jsx').read_text()
# Transformed source still keeps readable JSX text for our markers.
has_header = 'Exam usage' in t
has_cell = 'coverageCell' in t
# Old pattern: StatusBadge immediately followed by exam_coverage_count in same cell
old_nested = bool(re.search(
    r'StatusBadge[\s\S]{0,80}exam_coverage_count',
    t,
)) and not has_cell
print(f'has_header={has_header} has_cell={has_cell} old_nested={old_nested}')
raise SystemExit(0 if has_header and has_cell and not old_nested else 1)
PY
  then
    pass "served module does not nest coverage under StatusBadge"
  else
    fail "served module still nests coverage under Status"
  fi
else
  warn "could not fetch Vite module directly — UI may still work via HMR"
fi

section "3. Login + resolve demo bank"
TOKEN=$(curl -sf -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login failed"
AUTH="Authorization: Bearer $TOKEN"
pass "logged in as $EMAIL"

COURSE_ID=$(curl -sf "$API/courses" -H "$AUTH" | python3 -c "
import sys,json
cs=json.load(sys.stdin)
print(next((c['course_id'] for c in cs if c.get('course_code')=='DEMO 101'), cs[0]['course_id'] if cs else ''))
")
BANK_ID=$(curl -sf "$API/banks/$COURSE_ID" -H "$AUTH" | python3 -c "
import sys,json
bs=[b for b in json.load(sys.stdin) if b.get('status')!='archived' and (b.get('question_count') or 0)>0]
print(bs[0]['bank_id'] if bs else '')
")
OFFERING_ID=$(curl -sf "$API/courses/$COURSE_ID/offerings" -H "$AUTH" | python3 -c "
import sys,json
os_=[o for o in json.load(sys.stdin) if o.get('status')!='archived']
print(os_[0]['offering_id'] if os_ else '')
")
[[ -n "$COURSE_ID$BANK_ID$OFFERING_ID" ]] || fail "missing course/bank/offering"
log "course_id=$COURSE_ID bank_id=$BANK_ID offering_id=$OFFERING_ID"

QUESTIONS=$(curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$AUTH")
echo "$QUESTIONS" | python3 -c "
import json,sys
qs=json.load(sys.stdin)
assert qs and 'exam_coverage_count' in qs[0]
print('questions', len(qs))
for q in qs[:5]:
    print(f\"  q={q['question_id']} coverage={q['exam_coverage_count']} text={q['question_text'][:50]!r}\")
" | tee -a "$LOG"
QID=$(echo "$QUESTIONS" | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['question_id'])")
BASELINE=$(echo "$QUESTIONS" | python3 -c "
import sys,json
qid=int('$QID')
print(next(q['exam_coverage_count'] for q in json.load(sys.stdin) if q['question_id']==qid))
")
log "tracking question_id=$QID baseline_coverage=$BASELINE"
pass "bank questions expose exam_coverage_count"

# ensure bank on offering
ASSIGN=$(curl -s -o /tmp/pr556_w_assign.json -w "%{http_code}" -X POST \
  "$API/offerings/$OFFERING_ID/banks" -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"bank_id\":$BANK_ID}")
log "assign bank http=$ASSIGN body=$(cat /tmp/pr556_w_assign.json)"
[[ "$ASSIGN" == "201" || "$ASSIGN" == "200" || "$ASSIGN" == "409" ]] || fail "assign failed"
pass "bank on offering"

coverage() {
  curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$AUTH" | python3 -c "
import sys,json
qid=int('$QID')
print(next(q['exam_coverage_count'] for q in json.load(sys.stdin) if q['question_id']==qid))
"
}

section "4. Live API story — attach → exclude → reinclude → delete (Kohei point A)"
TITLE="Kohei walkthrough $(date +%s)"
EXAM_JSON=$(curl -sf -X POST "$API/exams" -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"$TITLE\",\"exam_date\":\"2026-11-01\",\"instructions\":\"walkthrough\",\"total_marks\":10}")
CREATED_EXAM=$(echo "$EXAM_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])")
log "created exam_id=$CREATED_EXAM title=$TITLE"
pass "exam created"

ATTACH=$(curl -s -o /tmp/pr556_w_attach.json -w "%{http_code}" \
  -X POST "$API/exams/$CREATED_EXAM/questions/bulk" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"questions\":[{\"question_id\":$QID,\"question_number\":1,\"marks\":1,\"is_mandatory\":false}]}")
log "attach http=$ATTACH body=$(cat /tmp/pr556_w_attach.json)"
[[ "$ATTACH" == "201" ]] || fail "attach failed"
EQ_ID=$(python3 -c "import json; print(json.load(open('/tmp/pr556_w_attach.json'))[0]['exam_question_id'])")
log "exam_question_id=$EQ_ID is_excluded=$(python3 -c "import json; print(json.load(open('/tmp/pr556_w_attach.json'))[0]['is_excluded'])")"

C1=$(coverage)
log "STATE after attach: coverage=$C1 (expect $((BASELINE+1)))"
[[ "$C1" == "$((BASELINE+1))" ]] || fail "coverage did not +1 after attach"
pass "attach raised coverage $BASELINE → $C1  ← this is what UI 'Used in N exams' would show"

EXCLUDE=$(curl -s -o /tmp/pr556_w_ex.json -w "%{http_code}" \
  -X PATCH "$API/exams/$CREATED_EXAM/questions/$EQ_ID" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"is_excluded":true}')
log "exclude PATCH http=$EXCLUDE body=$(cat /tmp/pr556_w_ex.json)"
[[ "$EXCLUDE" == "200" ]] || fail "exclude failed"
EX_FLAG=$(python3 -c "import json; print(json.load(open('/tmp/pr556_w_ex.json'))['is_excluded'])")
[[ "$EX_FLAG" == "True" ]] || fail "PATCH did not set is_excluded true (got $EX_FLAG)"

C2=$(coverage)
log "STATE after exclude: coverage=$C2 (expect $BASELINE)"
log "  Kohei's bug was: coverage would STILL be $C1 here because SQL ignored is_excluded"
[[ "$C2" == "$BASELINE" ]] || fail "EXCLUDED question still counted — Kohei point A NOT fixed"
pass "exclude dropped coverage $C1 → $C2  ← Kohei point A fixed in live API"

INCLUDE=$(curl -s -o /tmp/pr556_w_in.json -w "%{http_code}" \
  -X PATCH "$API/exams/$CREATED_EXAM/questions/$EQ_ID" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"is_excluded":false}')
log "reinclude PATCH http=$INCLUDE"
C3=$(coverage)
log "STATE after reinclude: coverage=$C3 (expect $((BASELINE+1)))"
[[ "$C3" == "$((BASELINE+1))" ]] || fail "reinclude did not restore coverage"
pass "reinclude restored coverage → $C3"

DEL=$(curl -s -o /tmp/pr556_w_del.json -w "%{http_code}" \
  -X DELETE "$API/exams/$CREATED_EXAM" -H "$AUTH")
log "delete exam http=$DEL"
CREATED_EXAM=""
C4=$(coverage)
log "STATE after delete: coverage=$C4 (expect $BASELINE)"
[[ "$C4" == "$BASELINE" ]] || fail "cleanup did not restore baseline"
pass "delete restored baseline → $C4"

section "5. Repeat API story twice more (stability)"
for run in 1 2; do
  TITLE="Kohei repeat $run $(date +%s)"
  EXAM_JSON=$(curl -sf -X POST "$API/exams" -H "$AUTH" -H 'Content-Type: application/json' \
    -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"$TITLE\",\"exam_date\":\"2026-11-01\",\"instructions\":\"repeat\",\"total_marks\":10}")
  CREATED_EXAM=$(echo "$EXAM_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['exam_id'])")
  ATTACH=$(curl -s -o /tmp/pr556_w_attach.json -w "%{http_code}" \
    -X POST "$API/exams/$CREATED_EXAM/questions/bulk" \
    -H "$AUTH" -H 'Content-Type: application/json' \
    -d "{\"questions\":[{\"question_id\":$QID,\"question_number\":1,\"marks\":1,\"is_mandatory\":false}]}")
  EQ_ID=$(python3 -c "import json; print(json.load(open('/tmp/pr556_w_attach.json'))[0]['exam_question_id'])")
  A=$(coverage)
  curl -sf -X PATCH "$API/exams/$CREATED_EXAM/questions/$EQ_ID" \
    -H "$AUTH" -H 'Content-Type: application/json' -d '{"is_excluded":true}' >/dev/null
  B=$(coverage)
  curl -sf -X PATCH "$API/exams/$CREATED_EXAM/questions/$EQ_ID" \
    -H "$AUTH" -H 'Content-Type: application/json' -d '{"is_excluded":false}' >/dev/null
  C=$(coverage)
  curl -sf -X DELETE "$API/exams/$CREATED_EXAM" -H "$AUTH" >/dev/null
  CREATED_EXAM=""
  D=$(coverage)
  log "repeat $run: attach=$A exclude=$B reinclude=$C cleanup=$D baseline=$BASELINE"
  python3 -c "
b=int('$BASELINE'); a=int('$A'); ex=int('$B'); r=int('$C'); d=int('$D')
assert a==b+1 and ex==b and r==b+1 and d==b, (b,a,ex,r,d)
" || fail "repeat $run failed"
  pass "repeat $run stable"
done

section "6. Automated test suites (Kohei asked for excluded coverage test)"
log "pytest integration (pass 1)..."
docker compose exec -T backend pytest tests/integration/test_exam_coverage_count_integration.py -v \
  2>&1 | tee -a "$LOG" | tail -20
pass "pytest pass 1"
log "pytest integration (pass 2)..."
docker compose exec -T backend pytest tests/integration/test_exam_coverage_count_integration.py -q \
  2>&1 | tee -a "$LOG" | tail -10
pass "pytest pass 2"

log "vitest detail page (covers Exam usage columnheader)..."
docker compose exec -T frontend npm test -- --run src/tests/QuestionBankDetailPage.test.jsx \
  2>&1 | tee -a "$LOG" | tail -20
pass "vitest passed"

section "7. Original smoke + new smoke"
./scripts/smoke-exam-coverage-count.sh 2>&1 | tee -a "$LOG" | tail -15
pass "original smoke-exam-coverage-count.sh"
RUNS=2 ./scripts/smoke-pr556-coverage-excluded.sh 2>&1 | tee -a "$LOG" | rg 'PASS:|FAIL:|WARN:|All PR' | tee -a "$LOG"
pass "smoke-pr556-coverage-excluded.sh"

section "8. Merge / #557 conflict awareness"
git fetch origin dev feature/512/short-answer-cloze >/dev/null 2>&1 || true
if git merge-tree "$(git merge-base HEAD origin/dev)" HEAD origin/dev 2>/dev/null | grep -q '<<<<<<<'; then
  fail "conflicts vs origin/dev"
else
  pass "no merge conflicts vs origin/dev"
fi
if git show origin/feature/512/short-answer-cloze:frontend/src/pages/QuestionBankDetailPage.jsx 2>/dev/null | grep -q 'Exam usage'; then
  pass "#557 already has Exam usage column"
else
  warn "#557 still nests under Status — merge #556 FIRST, then sync #557 (expected)"
fi
if git show origin/feature/512/short-answer-cloze:backend/app/routers/questions.py 2>/dev/null | grep -q 'eq.is_excluded = FALSE'; then
  pass "#557 already has is_excluded filter"
else
  warn "#557 missing is_excluded filter until it syncs onto merged #556 (expected)"
fi

section "DONE"
pass "Kohei walkthrough complete — both review points verified live"
log "Full log: $LOG"
log "Manual UI check: $UI → login $EMAIL / $PASS → Question Banks → bank $BANK_ID"
log "  Look for table headers: Status | Exam usage | Labels"
log "  Status cell = badge only; Exam usage cell = 'Used in N exams' or —"
