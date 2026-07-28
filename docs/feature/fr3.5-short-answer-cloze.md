# FR3.5 — Short-answer & cloze question types (MVP)

PR: [#557](https://github.com/UBCO-COSC499-S2026/capstone-team-6/pull/557) · Branch: `feature/512/short-answer-cloze`

This PR also includes the cleaned question-bank UI and the UR2.27 share / Manage Shares workflow merged from #555 so reviewers can test FR3.5 and sharing together.

## Requirement mapping

| ID | Requirement | This PR |
|----|-------------|---------|
| **FR3.5** | Support MC, multi-select, T/F, **short-answer**, and **cloze** when import formats support them | Bank create/list/edit + Blackboard FIB/FIB_PLUS/SR + Respondus Type: F |
| **UR2.3** | Add questions with correct answers to a bank | Extended for typed accepted answers |
| **UR2.25 / FR3.2–3.4** | Import common formats; preserve content when supported | FIB / Type F no longer skipped as unsupported |
| **UR2.2** | Manage question banks | Create/list/archive filters |
| **UR2.4** | Tag questions | Tag add + list-by-tag |
| **UR2.27** | Share banks with other instructors | Share modal + Manage Shares (aligned with #545) |

**Scope notes**
- Respondus **text** `Type: F` and Respondus **CSV** `FB` are supported (preview + import → `short_answer`). Multiple `Answers:` synonym lines for the same question number are kept for Type F.
- Export **skips** short_answer/cloze rather than emitting them as MC (until typed export exists).

## Design (MVP scope)

### What ships
1. `question.question_type`: `mc | ma | tf | short_answer | cloze`
2. Accepted answers stored on `answer_option` with **`is_displayed = false`** (never printed as lettered MC choices)
3. Cloze multi-blank via `answer_option.blank_key`
4. Question bank UI: type selector + accepted-answer editor; cards show type badge and accepted-answer panel
5. Exam construction **excludes** `short_answer` / `cloze` (`exam_eligible=false`) until typed grading exists
6. **Share / Manage Shares** (aligned with merged #545 share UX): owners invite by email, change view/edit, and **Remove** without opening the question list

### Explicit non-goals (follow-up)
- OMR / typed response grading
- Printing blank lines on PDF/DOCX variants
- Variant shuffle for cloze blanks
- Essay (ESS / Type: E)

## Migration

- `infrastructure/database/migrations/0012_question_short_answer_cloze.sql`
- `infrastructure/database/init/22_question_short_answer_cloze.sql`

Share migrations from the #555 merge (if applying on an existing DB):

- `0008_question_bank_share.sql`
- `0009_question_bank_share_permission_normalize.sql`
- `0010_question_bank_share_can_manage_shares.sql`

## How to test

Prerequisites: `docker compose up -d`, then (if needed):

```bash
docker compose exec -T db psql -U mcq_user -d mcq_platform \
  -f - < infrastructure/database/migrations/0012_question_short_answer_cloze.sql
docker compose restart backend
```

### Backend pytest

| File | What it covers |
|------|----------------|
| `tests/test_short_answer_cloze_parsers.py` | Blackboard FIB/FIB_PLUS/SR and Respondus Type F parsing |
| `tests/integration/test_short_answer_cloze_integration.py` | Create SA/cloze, exam gate, edit accepted answers |
| `tests/test_questions.py` | MC create/list/update/archive regressions |
| `tests/test_question_banks.py` | Bank CRUD + `fetchval` fakes for share helpers |
| `tests/test_question_bank_shares.py` | Share API unit coverage |
| `tests/integration/test_share_workflow_demo_integration.py` | Seeded share workflow |
| `tests/integration/test_shared_bank_question_crud_integration.py` | Shared bank question CRUD permissions |

```bash
docker compose exec -T backend pytest \
  tests/test_short_answer_cloze_parsers.py \
  tests/integration/test_short_answer_cloze_integration.py \
  tests/test_questions.py \
  tests/test_question_banks.py \
  tests/test_question_bank_shares.py \
  tests/integration/test_share_workflow_demo_integration.py \
  tests/integration/test_shared_bank_question_crud_integration.py \
  -q
```

### Frontend vitest

| File | What it covers |
|------|----------------|
| `QuestionForm.test.jsx` | Create form including type / save payload |
| `QuestionBankDetailPage.test.jsx` | Cards, CRUD, Share / Manage, permission gates |
| `QuestionBankShareModal.test.jsx` | Add / change / remove access |
| `QuestionBanksOverview.test.jsx` | Manage Shares tab (modal only, no nav to questions), revoke |
| `QuestionBanks.test.jsx` | Course-scoped bank list + share icon |
| `QuestionTags.test.jsx` | Tag chips |

```bash
docker compose exec -T frontend npm test -- --run \
  src/tests/QuestionForm.test.jsx \
  src/tests/QuestionBankDetailPage.test.jsx \
  src/tests/QuestionBankShareModal.test.jsx \
  src/tests/QuestionBanksOverview.test.jsx \
  src/tests/QuestionBanks.test.jsx \
  src/tests/QuestionTags.test.jsx
```

### Smoke scripts (API against local stack)

| Script | What it verifies |
|--------|------------------|
| `smoke-short-answer-cloze.sh` | Create SA + cloze; list `exam_eligible=false`; hidden accepted answers |
| `smoke-question-bank-requirements.sh` | UR2.2 / UR2.3 / UR2.4 / FR3.5 on one bank |
| `smoke-question-bank-multi-bank.sh` | Three banks (MC+SA, cloze+MC, SA-only); edit/tag/archive/isolation |
| `smoke-question-bank-double-pass.sh` | Runs the three scripts above **twice** (flake catch) |
| `smoke-question-bank-share.sh` | Bidirectional share between instructor1 and instructor2 |
| `smoke-multi-email-share.sh` | Share to instructor2, instructor3, alex.rivera@ubco.ca; upgrade edit; revoke |
| `smoke-multi-email-manage-shares.sh` | Share to three emails; partial revoke; full revoke; empty share list |

```bash
./scripts/smoke-short-answer-cloze.sh
./scripts/smoke-question-bank-requirements.sh
./scripts/smoke-question-bank-multi-bank.sh
./scripts/smoke-question-bank-double-pass.sh
./scripts/smoke-question-bank-share.sh
./scripts/smoke-multi-email-share.sh
./scripts/smoke-multi-email-manage-shares.sh
```

**Accounts (password `password123`):**

- `instructor@example.com` — owner
- `instructor2@example.com`, `instructor3@example.com`, `alex.rivera@ubco.ca` — share recipients

**Note:** Step 7 of `smoke-multi-email-share.sh` soft-skips FR3.1 `exam_coverage_count` when that field is not on this branch (covered by #556).

### Manual UI

**Short answer / cloze**

1. Login `instructor@example.com` / `password123`
2. Open a bank → **New Question** → Short answer or Cloze → save
3. Card shows type badge + accepted answers (not A/B/C)
4. Edit accepted answers → save
5. Exam builder available questions must **not** list SA/cloze

**Manage Shares (revoke access)**

1. **Question Banks** → **Manage Shares**
2. Click a shared-out bank → opens **Manage sharing** only (does **not** go to questions)
3. Add / change permission / **Remove**
4. As the removed instructor, confirm the bank is gone from **Shared With Me**

## Merge notes

Additive on `dev`. This branch already merges share (#555) with FR3.5. Expected further touch-ups if #556 (coverage) or #550–#552 (labels) land first — keep `question_type` / accepted answers **and** share / coverage / label fields.
