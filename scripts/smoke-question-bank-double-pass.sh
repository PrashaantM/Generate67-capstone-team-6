#!/usr/bin/env bash
# Double-pass runner: executes QB smoke scripts twice (fresh banks each pass).
# Use to catch flaky API / isolation issues across multiple banks.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

RED='\033[0;31m'; GREEN='\033[0;32m'; CYAN='\033[0;36m'; NC='\033[0m'
fail(){ echo -e "${RED}FAIL:${NC} $*" >&2; exit 1; }
pass(){ echo -e "${GREEN}PASS:${NC} $*"; }
info(){ echo -e "${CYAN}==>${NC} $*"; }

SCRIPTS=(
  scripts/smoke-short-answer-cloze.sh
  scripts/smoke-question-bank-requirements.sh
  scripts/smoke-question-bank-multi-bank.sh
)

for s in "${SCRIPTS[@]}"; do
  [[ -x "$s" ]] || chmod +x "$s"
  [[ -f "$s" ]] || fail "missing $s"
done

run_pass() {
  local n="$1"
  info "Double-pass round $n — FR3.5 short-answer/cloze"
  bash scripts/smoke-short-answer-cloze.sh
  info "Double-pass round $n — requirements checklist"
  bash scripts/smoke-question-bank-requirements.sh
  info "Double-pass round $n — multi-bank isolation"
  bash scripts/smoke-question-bank-multi-bank.sh
  pass "Round $n complete"
}

run_pass 1
run_pass 2

echo -e "${GREEN}Double-pass QB smoke suite finished (2×3 scripts).${NC}"
