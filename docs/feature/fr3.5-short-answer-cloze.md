# FR3.5 — Short-answer & cloze (manual testing)

PR: [#557](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/557) · Branch: `feature/512/short-answer-cloze`

## Start local stack

```bash
cd capstone-team-6
git checkout feature/512/short-answer-cloze
docker compose up -d
```

If the DB was created before this feature, apply the migration once:

```bash
docker compose exec -T db psql -U mcq_user -d mcq_platform \
  -f - < infrastructure/database/migrations/0012_question_short_answer_cloze.sql
docker compose restart backend frontend
```

## Open the app

| Service | URL |
|---------|-----|
| **UI** | http://localhost:5173 |
| Backend API | http://localhost:8000 |

**Login:** `instructor@example.com` / `password123`

## Scripts to run (API smoke)

From the repo root, with the stack up:

```bash
./scripts/smoke-fr35-pr557-workflow.sh
./scripts/smoke-short-answer-cloze.sh
./scripts/smoke-question-bank-requirements.sh
./scripts/smoke-question-bank-multi-bank.sh
./scripts/smoke-question-bank-double-pass.sh
./scripts/smoke-question-bank-share.sh
./scripts/smoke-multi-email-share.sh
./scripts/smoke-multi-email-manage-shares.sh
./scripts/smoke-exam-coverage-count.sh
```

| Script | What it checks |
|--------|----------------|
| `smoke-fr35-pr557-workflow.sh` | Full #512/#517/#557 path: create all types, BB FIB/FIB_PLUS, Respondus Type F + Answers:, CSV FB, export skips, exam gate, share view |
| `smoke-short-answer-cloze.sh` | Create SA + cloze; `exam_eligible=false`; hidden accepted answers |
| `smoke-question-bank-requirements.sh` | UR2.2 / UR2.3 / UR2.4 / FR3.5 on one bank |
| `smoke-question-bank-multi-bank.sh` | Several banks; edit / tag / archive / isolation |
| `smoke-question-bank-double-pass.sh` | Runs the main bank smokes twice |
| `smoke-question-bank-share.sh` | Share between instructor1 and instructor2 |
| `smoke-multi-email-share.sh` | Share to multiple emails; upgrade edit; revoke |
| `smoke-multi-email-manage-shares.sh` | Manage Shares list / partial revoke / full revoke |
| `smoke-exam-coverage-count.sh` | FR3.1 `exam_coverage_count` on bank questions |

**Share test accounts** (password `password123`):

- `instructor@example.com` — owner
- `instructor2@example.com`, `instructor3@example.com`, `alex.rivera@ubco.ca` — recipients

## Manual testing (UI)

### Short answer / cloze

1. Open http://localhost:5173 → login as `instructor@example.com` / `password123`
2. **Question Banks** → open any bank you own (or create one)
3. **New Question**
4. Change **Question type** to **Short answer**
   - Add accepted answers (e.g. `Paris`, `paris`)
   - Set difficulty → **Save to Bank**
5. Confirm the card shows a **Short answer** badge and an **Accepted answers** list (not A/B/C options)
6. **New Question** again → type **Cloze / fill-in-the-blank**
   - Prompt like `[a] is the capital of [b].`
   - Accepted answers with blank keys `a` / `b`
   - Save and confirm blank keys show on the card
7. Edit a SA/cloze question → change an accepted answer → save
8. Open an exam → available questions must **not** list short answer / cloze (bank only until typed grading)

### Import (Kohei’s FR3.5 import path)

1. In a bank, open **Import**
2. Try a Respondus **text** file with `Type: F` (fill-in) — preview should accept it (not “Unsupported question type (F)”)
3. Try a Blackboard file with `FIB` / `FIB_PLUS` / `SR` — preview should accept
4. Try a Respondus **CSV** row with type `FB` — preview should show short answer / accepted answers
5. Confirm import → questions appear as short answer / cloze with accepted answers

### Export

1. Export a bank that contains MC + short answer / cloze
2. Confirm SA/cloze are **skipped** (not written out as fake MC options)

### Share (optional)

1. **Question Banks** → **Manage Shares** (or bank detail → **Share**)
2. Share with `instructor2@example.com` (view or edit)
3. Logout → login as instructor2 → bank appears under **Shared With Me**
4. Remove access → instructor2 no longer sees it

## Scope notes

- Respondus text `Type: F` and CSV `FB` → `short_answer`
- Multiple `Answers:` synonym lines for the same question number are kept for Type F
- Export skips short_answer/cloze until typed export exists (export modal skip counts match)
- Exam construction stays MC / MA / TF only for now
- Bank-detail **Import CSV File** remains MC-oriented; use Blackboard/Respondus import (FIB / Type F / FB) from the banks overview for fill-in types
- Create/edit type picker includes MC, multi-select, T/F, short answer, and cloze
