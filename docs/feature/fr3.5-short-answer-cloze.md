# FR3.5 — Short-answer & cloze question types (MVP)

## Requirement mapping

| ID | Requirement | This PR |
|----|-------------|---------|
| **FR3.5** | Support MC, multi-select, T/F, **short-answer**, and **cloze** when the import format supports them | Yes — bank create/list + Blackboard FIB/FIB_PLUS/SR + Respondus Type: F |
| **UR2.3** | Add questions with correct answers to a bank | Extended for typed accepted answers |
| **UR2.25 / FR3.2–3.4** | Import common formats; preserve content when supported | FIB/F no longer skipped as unsupported |

## Design (MVP scope)

### What ships
1. `question.question_type`: `mc | ma | tf | short_answer | cloze`
2. Accepted answers stored on `answer_option` with **`is_displayed = false`** so they never render as lettered choices on paper exams
3. Cloze multi-blank via `answer_option.blank_key`
4. Question bank UI: type selector + accepted-answer editor
5. Exam construction **excludes** `short_answer` / `cloze` (paper/OMR stays MC-family until typed grading exists)

### Explicit non-goals (follow-up)
- OMR / typed response grading
- Printing blank lines on PDF/DOCX variants
- Variant shuffle for cloze blanks
- Essay (ESS / Type: E)

This matches issue **#512** guidance: do not stuff accepted strings into displayed options.

## Migration

- `infrastructure/database/migrations/0010_question_short_answer_cloze.sql`
- `infrastructure/database/init/22_question_short_answer_cloze.sql`

Uses **0010 / 22** to avoid clashes with open PRs claiming `0008`/`0009`/`20`/`21` (#550 labels, #555 share).

## How to test

```bash
docker compose up -d
docker compose exec -T backend pytest \
  tests/test_short_answer_cloze_parsers.py \
  tests/integration/test_short_answer_cloze_integration.py \
  tests/test_questions.py \
  tests/test_question_banks.py -q

# FR3.5 only
./scripts/smoke-short-answer-cloze.sh

# UR2.2 / UR2.3 / UR2.4 / FR3.5 checklist on one bank
./scripts/smoke-question-bank-requirements.sh

# Three banks: MC+SA, cloze+MC, SA-only — edit/tag/archive/isolation
./scripts/smoke-question-bank-multi-bank.sh

# Run all three scripts twice (catch flaky isolation)
./scripts/smoke-question-bank-double-pass.sh
```

### Manual UI
1. Login `instructor@example.com` / `password123`
2. Open a question bank → **New Question**
3. Choose **Short answer** or **Cloze** → add accepted answers → save
4. Confirm card shows type badge + accepted answers (not A/B/C options)
5. **Edit** the question → change accepted answers → save; confirm list updates
6. Open exam builder available questions → short-answer/cloze **must not appear**
7. Import a Blackboard line starting with `FIB` or Respondus `Type: F` → preview/import succeeds

## Merge notes

Additive on `dev`. Expected light touch on `questions.py` / `QuestionBankDetailPage.jsx` / `QuestionForm.jsx` if #555 or #551 merge first — resolve by keeping both share flags and `question_type` fields.
