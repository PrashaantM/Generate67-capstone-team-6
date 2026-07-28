#!/usr/bin/env bash
# FR3.1 / PR #556 — thorough coverage + exclusion + UI-source verification.
# Logs every step so failures show exactly where count / UI semantics break.
#
# Usage:
#   ./scripts/smoke-pr556-coverage-excluded.sh
#   RUNS=3 ./scripts/smoke-pr556-coverage-excluded.sh
#
# Requires: docker compose stack (backend :8000, frontend :5173).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="${API_BASE:-http://localhost:8000/api/v1}"
UI="${UI_BASE:-http://localhost:5173}"
PASS="${SEED_PASSWORD:-password123}"
EMAIL="${INSTRUCTOR_EMAIL:-instructor@example.com}"
RUNS="${RUNS:-3}"
LOG_DIR="${LOG_DIR:-$ROOT/scripts/logs}"
STAMP="$(date +%Y%m%d-%H%M%S)"
LOG_FILE="${LOG_DIR}/pr556-coverage-${STAMP}.log"

mkdir -p "$LOG_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
NC='\033[0m'

log()  { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG_FILE"; }
pass() { echo -e "${GREEN}PASS:${NC} $*" | tee -a "$LOG_FILE"; }
warn() { echo -e "${YELLOW}WARN:${NC} $*" | tee -a "$LOG_FILE"; }
fail() { echo -e "${RED}FAIL:${NC} $*" | tee -a "$LOG_FILE" >&2; exit 1; }

json_get() {
  # Usage: echo "$json" | json_get field [nested ...]
  # Read JSON from stdin; path parts come from argv after -c.
  local path_json
  path_json=$(python3 -c 'import json,sys; print(json.dumps(sys.argv[1:]))' "$@")
  PATH_JSON="$path_json" python3 -c '
import json, os, sys
data = json.load(sys.stdin)
cur = data
for part in json.loads(os.environ["PATH_JSON"]):
    cur = cur[int(part)] if part.isdigit() else cur[part]
print("" if cur is None else cur)
'
}

coverage_for() {
  local bank_id="$1" qid="$2"
  curl -sf "$API/banks/$bank_id/questions?status=active" -H "$AUTH_HEADER" \
    | python3 -c "
import json,sys
qid=int('$qid')
for q in json.load(sys.stdin):
    if q['question_id']==qid:
        print(q.get('exam_coverage_count', 'MISSING'))
        break
else:
    print('MISSING_QUESTION')
"
}

log "=== PR #556 coverage smoke start ==="
log "log_file=$LOG_FILE"
log "api=$API ui=$UI runs=$RUNS email=$EMAIL"

# --- Login ---
TOKEN=$(curl -sf -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])") \
  || fail "login failed — is backend up on $API ?"
AUTH_HEADER="Authorization: Bearer $TOKEN"
pass "login as $EMAIL"

# --- Resolve DEMO course / bank / offering ---
COURSES=$(curl -sf "$API/courses" -H "$AUTH_HEADER")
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
log "course_id=$COURSE_ID"

BANKS=$(curl -sf "$API/banks/$COURSE_ID" -H "$AUTH_HEADER")
BANK_ID=$(echo "$BANKS" | python3 -c "
import sys,json
banks=json.load(sys.stdin)
active=[b for b in banks if b.get('status')!='archived' and (b.get('question_count') or 0)>0]
print(active[0]['bank_id'] if active else '')
")
[[ -n "$BANK_ID" ]] || fail "no bank with questions"
log "bank_id=$BANK_ID"

OFFERINGS=$(curl -sf "$API/courses/$COURSE_ID/offerings" -H "$AUTH_HEADER")
OFFERING_ID=$(echo "$OFFERINGS" | python3 -c "
import sys,json
offs=json.load(sys.stdin)
active=[o for o in offs if o.get('status')!='archived']
print(active[0]['offering_id'] if active else '')
")
[[ -n "$OFFERING_ID" ]] || fail "no offering"
log "offering_id=$OFFERING_ID"

QUESTIONS=$(curl -sf "$API/banks/$BANK_ID/questions?status=active" -H "$AUTH_HEADER")
QID=$(echo "$QUESTIONS" | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['question_id'])")
BASELINE=$(coverage_for "$BANK_ID" "$QID")
[[ "$BASELINE" != "MISSING"* ]] || fail "baseline coverage missing for q=$QID"
log "question_id=$QID baseline_coverage=$BASELINE"

# Assign bank to offering (409 already assigned is fine)
ASSIGN_BODY=$(curl -s -o /tmp/pr556_assign.json -w "%{http_code}" -X POST \
  "$API/offerings/$OFFERING_ID/banks" -H "$AUTH_HEADER" -H 'Content-Type: application/json' \
  -d "{\"bank_id\":$BANK_ID}")
log "assign_bank http=$ASSIGN_BODY body=$(cat /tmp/pr556_assign.json 2>/dev/null || true)"
if [[ "$ASSIGN_BODY" != "201" && "$ASSIGN_BODY" != "200" && "$ASSIGN_BODY" != "409" ]]; then
  fail "assign bank failed ($ASSIGN_BODY)"
fi
pass "bank assigned (or already assigned) to offering"

# --- UI source / served app checks (no browser required) ---
log "--- UI source checks ---"
DETAIL_JS="$ROOT/frontend/src/pages/QuestionBankDetailPage.jsx"
rg -q 'Exam usage' "$DETAIL_JS" || fail "UI source missing 'Exam usage' column header"
rg -q 'coverageCell' "$DETAIL_JS" || fail "UI source missing dedicated coverageCell"
# Coverage must NOT nest under StatusBadge in the same cell anymore.
python3 - "$DETAIL_JS" <<'PY' || fail "coverage still nested under Status cell"
from pathlib import Path
import re, sys
text = Path(sys.argv[1]).read_text()
# Find StatusBadge usage block and ensure exam_coverage_count is not inside that <td>
# Simple structural check: StatusBadge <td> should close before coverageCell <td>
status_td = re.search(
    r"<td>\s*<StatusBadge status=\{question\.status\} />\s*</td>",
    text,
)
coverage_td = re.search(
    r'<td className=\{styles\.coverageCell\}>',
    text,
)
header = "Exam usage" in text
if not status_td:
    raise SystemExit("Status badge is not in its own <td>")
if not coverage_td:
    raise SystemExit("coverageCell <td> missing")
if not header:
    raise SystemExit("Exam usage header missing")
if status_td.start() > coverage_td.start():
    raise SystemExit("coverage cell appears before status cell unexpectedly")
print("status_own_td=yes coverage_own_td=yes header=yes")
PY
pass "UI source: Exam usage is its own column (not under Status)"

UI_CODE=$(curl -s -o /tmp/pr556_ui.html -w "%{http_code}" "$UI/" || true)
log "frontend root http=$UI_CODE"
if [[ "$UI_CODE" == "200" ]]; then
  pass "frontend reachable at $UI"
else
  warn "frontend not reachable ($UI_CODE) — skipping live UI fetch checks"
fi

# SQL filter presence in live mounted backend source
rg -q 'eq.is_excluded = FALSE' "$ROOT/backend/app/routers/questions.py" \
  || fail "backend SQL missing is_excluded = FALSE filter"
pass "backend SQL filters out is_excluded rows"

run_once() {
  local run="$1"
  local created_exam="" exam_question_id=""
  log "========== RUN $run / $RUNS =========="

  cleanup() {
    if [[ -n "${created_exam:-}" ]]; then
      local code
      code=$(curl -s -o /tmp/pr556_del.json -w "%{http_code}" \
        -X DELETE "$API/exams/$created_exam" -H "$AUTH_HEADER" || true)
      log "cleanup delete exam=$created_exam http=$code"
      if [[ "$code" != "204" && "$code" != "200" ]]; then
        curl -sf -X PATCH "$API/exams/$created_exam" -H "$AUTH_HEADER" \
          -H 'Content-Type: application/json' -d '{"status":"archived"}' >/dev/null 2>&1 \
          || curl -sf -X PATCH "$API/exams/$created_exam/status" -H "$AUTH_HEADER" \
               -H 'Content-Type: application/json' -d '{"status":"archived"}' >/dev/null 2>&1 \
          || warn "could not delete/archive exam $created_exam"
      fi
    fi
  }
  trap cleanup EXIT

  # 1) Create draft exam + attach question
  local title="PR556 Coverage Run${run} $(date +%s)"
  local exam_json
  exam_json=$(curl -sf -X POST "$API/exams" -H "$AUTH_HEADER" \
    -H 'Content-Type: application/json' \
    -d "{\"offering_id\":$OFFERING_ID,\"exam_title\":\"$title\",\"exam_date\":\"2026-11-01\",\"instructions\":\"pr556 smoke\",\"total_marks\":10}")
  created_exam=$(echo "$exam_json" | json_get exam_id)
  [[ -n "$created_exam" ]] || fail "create exam failed: $exam_json"
  log "created exam_id=$created_exam title=$title"

  local attach_code
  attach_code=$(curl -s -o /tmp/pr556_attach.json -w "%{http_code}" \
    -X POST "$API/exams/$created_exam/questions/bulk" \
    -H "$AUTH_HEADER" -H 'Content-Type: application/json' \
    -d "{\"questions\":[{\"question_id\":$QID,\"question_number\":1,\"marks\":1,\"is_mandatory\":false}]}")
  log "attach http=$attach_code body=$(cat /tmp/pr556_attach.json)"
  [[ "$attach_code" == "201" ]] || fail "bulk attach failed ($attach_code)"

  exam_question_id=$(python3 - <<PY
import json
data=json.load(open('/tmp/pr556_attach.json'))
# response may be list or object with questions
if isinstance(data, list):
    print(data[0].get('exam_question_id') or data[0].get('id') or '')
elif isinstance(data, dict):
    qs=data.get('questions') or data.get('items') or []
    if qs:
        print(qs[0].get('exam_question_id') or '')
    else:
        print(data.get('exam_question_id') or '')
else:
    print('')
PY
)
  if [[ -z "$exam_question_id" ]]; then
    # Fallback: list exam questions
    local eq_list
    eq_list=$(curl -sf "$API/exams/$created_exam/questions" -H "$AUTH_HEADER")
    exam_question_id=$(echo "$eq_list" | python3 -c "
import sys,json
qid=int('$QID')
data=json.load(sys.stdin)
rows=data if isinstance(data,list) else data.get('questions',[])
for r in rows:
    if r.get('question_id')==qid:
        print(r['exam_question_id']); break
")
  fi
  [[ -n "$exam_question_id" ]] || fail "could not resolve exam_question_id"
  log "exam_question_id=$exam_question_id"

  local after_attach
  after_attach=$(coverage_for "$BANK_ID" "$QID")
  log "coverage after attach=$after_attach (baseline=$BASELINE)"
  python3 -c "
b=int('$BASELINE'); a=int('$after_attach')
assert a == b + 1, f'expected +1 after attach, baseline={b} after={a}'
" || fail "coverage did not increase after attach"
  pass "run $run: coverage $BASELINE -> $after_attach after attach"

  # 2) Exclude question — coverage must drop back to baseline
  local patch_code
  patch_code=$(curl -s -o /tmp/pr556_exclude.json -w "%{http_code}" \
    -X PATCH "$API/exams/$created_exam/questions/$exam_question_id" \
    -H "$AUTH_HEADER" -H 'Content-Type: application/json' \
    -d '{"is_excluded": true}')
  log "exclude http=$patch_code body=$(cat /tmp/pr556_exclude.json)"
  [[ "$patch_code" == "200" ]] || fail "exclude PATCH failed ($patch_code)"

  local after_exclude
  after_exclude=$(coverage_for "$BANK_ID" "$QID")
  log "coverage after exclude=$after_exclude"
  python3 -c "
b=int('$BASELINE'); a=int('$after_exclude')
assert a == b, f'excluded question must not count; baseline={b} after_exclude={a}'
" || fail "coverage still counted excluded exam_question"
  pass "run $run: excluded question dropped coverage back to $after_exclude"

  # 3) Re-include — coverage must rise again
  patch_code=$(curl -s -o /tmp/pr556_include.json -w "%{http_code}" \
    -X PATCH "$API/exams/$created_exam/questions/$exam_question_id" \
    -H "$AUTH_HEADER" -H 'Content-Type: application/json' \
    -d '{"is_excluded": false}')
  log "reinclude http=$patch_code body=$(cat /tmp/pr556_include.json)"
  [[ "$patch_code" == "200" ]] || fail "reinclude PATCH failed ($patch_code)"

  local after_include
  after_include=$(coverage_for "$BANK_ID" "$QID")
  log "coverage after reinclude=$after_include"
  python3 -c "
b=int('$BASELINE'); a=int('$after_include')
assert a == b + 1, f'reinclude should restore +1; baseline={b} after={a}'
" || fail "coverage did not restore after reinclude"
  pass "run $run: reinclude restored coverage to $after_include"

  # 4) Cleanup exam — coverage back to baseline
  cleanup
  trap - EXIT
  created_exam=""

  local final
  final=$(coverage_for "$BANK_ID" "$QID")
  log "coverage after cleanup=$final"
  python3 -c "
b=int('$BASELINE'); f=int('$final')
assert f == b, f'cleanup should restore baseline {b}, got {f}'
" || fail "coverage did not return to baseline after cleanup"
  pass "run $run: cleanup restored baseline $final"
}

for ((i=1; i<=RUNS; i++)); do
  run_once "$i"
done

# --- Frontend unit tests (vitest) for column placement ---
log "--- vitest QuestionBankDetailPage coverage cases ---"
if docker compose exec -T frontend npm test -- --run src/tests/QuestionBankDetailPage.test.jsx 2>>"$LOG_FILE" | tee -a "$LOG_FILE" | tail -30; then
  pass "frontend QuestionBankDetailPage tests passed"
else
  fail "frontend QuestionBankDetailPage tests failed — see $LOG_FILE"
fi

# --- Backend integration tests (x2) ---
log "--- pytest coverage integration (pass 1) ---"
docker compose exec -T backend pytest tests/integration/test_exam_coverage_count_integration.py -q \
  2>>"$LOG_FILE" | tee -a "$LOG_FILE" \
  || fail "integration tests failed (pass 1)"
pass "integration tests pass 1"

log "--- pytest coverage integration (pass 2) ---"
docker compose exec -T backend pytest tests/integration/test_exam_coverage_count_integration.py -q \
  2>>"$LOG_FILE" | tee -a "$LOG_FILE" \
  || fail "integration tests failed (pass 2)"
pass "integration tests pass 2"

# --- Conflict checks vs origin/dev and #557 ---
log "--- merge conflict simulation ---"
cd "$ROOT"
git fetch origin dev feature/512/short-answer-cloze >/dev/null 2>&1 || true
if git merge-tree "$(git merge-base HEAD origin/dev)" HEAD origin/dev 2>/dev/null | rg -q '<<<<<<<'; then
  fail "merge-tree vs origin/dev reports conflicts"
else
  pass "no merge conflicts vs origin/dev (merge-tree)"
fi

# Simulate merging our working tree tip into #557's history by checking
# whether #557 already has the same files with different structure.
# Soft check: ensure our unique markers exist and #557 can adopt them.
if git show origin/feature/512/short-answer-cloze:frontend/src/pages/QuestionBankDetailPage.jsx >/tmp/pr557_detail.jsx 2>/dev/null; then
  if rg -q 'Exam usage' /tmp/pr557_detail.jsx; then
    pass "#557 already has Exam usage column — sync will be easy"
  else
    warn "#557 still nests coverage under Status — merge #556 first, then sync #557 to pick up column + is_excluded filter"
  fi
  if git show origin/feature/512/short-answer-cloze:backend/app/routers/questions.py 2>/dev/null \
      | rg -q 'eq.is_excluded = FALSE'; then
    pass "#557 already has is_excluded filter"
  else
    warn "#557 missing is_excluded filter — will pick it up when rebased onto merged #556"
  fi
fi

echo | tee -a "$LOG_FILE"
pass "All PR #556 smoke checks passed ($RUNS API runs + 2x pytest + vitest)"
log "Manual UI: $UI → login $EMAIL / $PASS"
log "  Question Banks → bank_id=$BANK_ID → confirm 'Exam usage' column separate from Status"
log "Full log: $LOG_FILE"
