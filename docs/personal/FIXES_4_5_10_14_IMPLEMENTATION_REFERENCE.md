# Fixes 4, 5, 10, and 14 — Implementation Reference

**Project:** Exam Management System — Capstone Team 6  
**Created:** July 9, 2026  
**Updated:** July 10, 2026 (architectural clarifications)  
**Requirements source:** Project #2 — Requirements S2026.pdf  
**Total estimated effort:** 11–16 days

This document reproduces the comprehensive issue breakdown from the July 9 planning session, updated with the July 10 simplification decisions for variant generation vs. exam builder responsibilities.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Implementation Order](#implementation-order)
3. [Issue 4 — Variant Generation](#issue-4--variant-generation)
4. [Issue 5 — Parametric Exam Construction](#issue-5--parametric-exam-construction)
5. [Issue 10 — Parameter Controls](#issue-10--parameter-controls)
6. [Issue 14 — Export Page Break](#issue-14--export-page-break)
7. [Requirements Traceability](#requirements-traceability)
8. [Key Files by Issue](#key-files-by-issue)
9. [Testing Checklist](#testing-checklist)

---

## Architecture Overview

The four issues split across two distinct workflows:

```mermaid
flowchart LR
    subgraph examBuilder [Exam Builder - Issues 5 and 10]
        Config[Configure parameters]
        Pools[Link question banks]
        AutoGen[Auto-select questions]
        Manual[Manual selection fallback]
    end

    subgraph variantPanel [Variant Panel - Issue 4]
        Finalize[Finalize exam]
        Shuffle[Shuffle questions and answers]
        Preview[Preview and answer key]
    end

    subgraph exportFlow [Export - Issue 14]
        Docx[DOCX export]
        Pdf[PDF export]
        PageBreak[Page break before answer key]
    end

    Config --> Pools --> AutoGen
    Config --> Manual
    AutoGen --> Finalize
    Manual --> Finalize
    Finalize --> Shuffle --> Preview
    Preview --> Docx
    Preview --> Pdf
    Docx --> PageBreak
    Pdf --> PageBreak
```

### Responsibility split (July 10 clarification)

| Area | Responsibility | Issues |
|------|----------------|--------|
| **Exam Builder** | Difficulty distribution, topic selection, question count, mandatory questions, linking question banks, auto-generation from pools | **5** (primary), **10** (controls) |
| **Variant Panel** | Shuffle finalized exam questions/answers; add new variants without deleting old ones; preview; answer key validation | **4** (simplified UI) |
| **Export** | Print-ready DOCX/PDF with answer key on a separate page | **14** |

### Simplified variant model (current direction)

- **V1** = original exam (not shuffled)
- **V2, V3, …** = generated variants in chronological order
- Each generate action **adds** variants; older variants remain visible
- No history tabs, no restore/activate UI, no regenerate confirmation modal
- Shuffle strategy handled by backend optimal algorithm (not user-selected per generation)
- Complex configuration belongs in **Exam Builder**, not the variant panel

---

## Implementation Order

### Recommended sequence

| Phase | Issue | Effort | Rationale |
|-------|-------|--------|-----------|
| 1 | **14** — Export page break | 0.5–1 day | Quick win, no dependencies |
| 2 | **4** — Variant generation | 3–5 days | High priority; unblocks student tracking |
| 3 | **10** — Parameter controls | 2–3 days | Improves UR2.9 UX before Issue 5 |
| 4 | **5** — Parametric generation | 5–7 days | Most complex; builds on 10 |

### Dependencies

**Can run in parallel:**
- Issue 4 ↔ Issue 14
- Issue 4 ↔ Issue 10
- Issue 14 ↔ Issue 10

**Must be sequential:**
- Issue 10 → Issue 5 (parameter UI enhances auto-generation UI)

### Parallel team options

```
Option A — Sequential (1 developer):  11–16 days
Option B — 2 developers:              8–12 days
Option C — 3 developers:              6–9 days
```

---

## Issue 4 — Variant Generation

**Branch:** `fix/exam-variant-generation` (backend), `fix/exam-variant-generation_frontend` (frontend)  
**Priority:** High  
**Effort:** 3–5 days  
**Requirements:** UR2.7, UR2.13, UR2.14, UR2.16, FR1.4, FR4.3, FR6.2

### Problem

Regenerating variants previously **deleted** all existing variants. That breaks student-variant tracking (UR2.13), loses answer keys (UR2.14), and removes audit evidence (FR1.4).

### Goal

Preserve all generated variants. Each new generation **adds** variants instead of replacing them. Backend tracks generation sessions for integrity; frontend stays simple.

### Acceptance criteria

- [ ] Previous variants preserved when generating more
- [ ] V1 row shows original exam; V2+ show generated variants with dates
- [ ] Generate modal: count input only (backend uses optimal shuffle)
- [ ] Preview and answer key work for any variant
- [ ] Student-variant assignments remain valid
- [ ] Answer keys accessible for all variants
- [ ] Backend stores `generation_id` per variant for audit/integrity
- [ ] No breaking changes to manual exam builder flow

### Sub-tasks

#### 4.1 — Database schema updates (0.5 days)

**Goal:** Track variant generation sessions without deleting history.

**Tasks:**
- Create `variant_generation_session` table (`generation_id`, `exam_id`, `count`, `strategy`, `generated_at`, `generated_by_user_id`, `is_active`, `notes`)
- Add `generation_id` FK to `exam_variant`
- Generation-aware unique indexes on `(exam_id, generation_id, variant_label)`
- Legacy index for variants without `generation_id`
- Migration in `infrastructure/database/init/11_variant_generation_versioning.sql`
- Add to `backend/tests/conftest.py` `SCHEMA_FILES`

**Files:**
- `infrastructure/database/init/11_variant_generation_versioning.sql`
- `backend/tests/conftest.py`

---

#### 4.2 — Update variant generation service (1 day)

**Goal:** Add variants per generation; archive instead of delete on regenerate.

**Tasks:**
- `create_generation_session()` — new session per generate call
- `generate_variants_for_exam()` — link variants to `generation_id`
- Regenerate **adds** a new generation (set prior `is_active=false` if needed)
- Optimal shuffle: questions + answers; avoid consecutive same correct-answer label
- `list_exam_variants` returns **all** variants across generations
- Fix SQL (`u.name` → `CONCAT(first_name, last_name)`)

**Files:**
- `backend/app/services/variant_generation.py`
- `backend/app/services/variant_shuffle.py`
- `backend/app/routers/exams.py`

---

#### 4.3 — API endpoints (1 day)

**Goal:** Expose variant list, generate, preview, answer key.

**Tasks:**
- `GET /exams/{id}/variants` — all variants (optional `generation_id` filter)
- `POST /exams/{id}/generate-variants` — `{ count }` only
- `GET /exams/{id}/variants/{variant_id}` — preview detail
- `GET /exams/{id}/variants/{variant_id}/answer-key` — validation
- History/activate/delete endpoints exist in backend but **not required in simplified frontend**

**Files:**
- `backend/app/routers/exams.py`
- `frontend/src/api/variants.js`

---

#### 4.4 — Frontend variant panel (1.5–2 days)

**Goal:** Simple variant list with generate, preview, and answer key.

**Tasks:**
- Single table: V1 (original) + V2+ rows sorted by `generated_at`
- Generate modal: count only, no strategy radios
- Success message: `Generated N new variant(s) (V2).`
- Preview modal with shuffled questions/options
- Answer key modal with validation state
- Remove: history tab, configure modal, regenerate UI, strategy selection, analytics

**Files:**
- `frontend/src/components/exams/ExamVariantPanel.jsx`
- `frontend/src/components/exams/ExamVariantPanel.module.css`
- `frontend/src/tests/ExamVariantPanel.test.jsx`

---

## Issue 5 — Parametric Exam Construction

**Branch:** `fix5` (to be created)  
**Priority:** High  
**Effort:** 5–7 days  
**Requirements:** UR2.9, FR4.1, UR2.21, UR2.6, FR5.1, FR3.1

### Problem

Instructors must manually select every question. `exam_construction_config` and `exam_question_pool` exist but are **not used** for automatic selection. FR4.1 requires "optional substitution from question pools."

### Goal

In Exam Builder, instructors configure parameters (question count, difficulty distribution, mandatory questions, linked banks) and the system auto-selects questions from pools.

### Current foundation (already exists)

| Component | Status |
|-----------|--------|
| `exam_construction_config` table | ✅ Schema + GET/PUT API |
| `exam_question_pool` table | ✅ Schema + CRUD API |
| `question.difficulty` field | ✅ easy/medium/hard |
| Manual exam builder | ✅ Full 3-step wizard |
| `parametric_exam_construction.py` | ⚠️ Prototype service, not wired to API |
| Auto-generation UI | ❌ Not built |

### Acceptance criteria

- [ ] Manual vs Auto-Generate mode toggle in Exam Builder
- [ ] Link question banks to exam with difficulty filters
- [ ] Configure `questions_per_exam` and `difficulty_distribution`
- [ ] Select mandatory questions before generation
- [ ] Preview shows availability and sample selection
- [ ] Auto-generate attaches questions with marks by difficulty
- [ ] Clear errors when pools lack sufficient questions
- [ ] Manual selection still works (backward compatible)
- [ ] Generated exam can be finalized and variants created (UR2.10)
- [ ] Templates (UR2.21) and usage tracking (FR3.1) — stretch goals

### Sub-tasks

#### 5.1 — Question pool schema validation (0.5 days)

**Goal:** Ensure schema supports parametric filtering.

**Tasks:**
- Verify `exam_question_pool` and `exam_construction_config` tables
- Confirm `question.difficulty` CHECK constraint
- Optional: add `usage_count`, `last_used_in_exam_id` for FR3.1
- Optional: indexes on `question.difficulty`
- Demo seed: `infrastructure/database/init/99_parametric_exam_seed.sql`

**Files:**
- `infrastructure/database/init/06_exam_question_pools.sql`
- `infrastructure/database/init/03_exams_results.sql`
- `infrastructure/database/init/99_parametric_exam_seed.sql`

---

#### 5.2 — Selection algorithm (1.5 days)

**Goal:** Auto-select questions from pools by difficulty distribution.

**Tasks:**
- Refactor `parametric_exam_construction.py` → `exam_auto_generation.py` (or extend existing)
- Read `exam_construction_config` as source of truth
- Support **multiple** linked pools with deduplication
- Stratified random sampling per difficulty (UR2.9)
- Include mandatory questions first (UR2.9)
- Assign marks by difficulty (FR5.1): default easy=1, medium=2, hard=3
- `validate_question_pool()` — return required vs available counts
- Optional seed for reproducibility (UR2.21)
- Update `exam.total_marks` after generation

**Files:**
- `backend/app/services/parametric_exam_construction.py` (refactor)
- `backend/tests/test_exam_auto_generation.py` (new)

---

#### 5.3 — REST API endpoints (1 day)

**Goal:** Expose auto-generation workflow to frontend.

**Tasks:**
- `POST /exams/{id}/auto-generate` — select + attach questions
- `POST /exams/{id}/preview-selection` — dry-run preview
- `GET /exams/{id}/pool-availability` — counts by difficulty
- Pool CRUD already exists: `GET/POST/DELETE /exams/{id}/question-pools`
- Optional templates: `POST/GET /exam-templates`, `POST /exams/{id}/apply-template/{id}`

**Files:**
- `backend/app/routers/exam_questions.py`
- `backend/app/schemas/exam_questions.py`

---

#### 5.4 — Configuration UI in Exam Builder (2 days)

**Goal:** Auto-Generate mode in Exam Builder with preview and generate.

**Tasks:**
- Mode toggle: **Manual Selection** | **Auto-Generate**
- `ExamAutoGenerationPanel.jsx` — main container
- `DifficultyDistributionConfig.jsx` — easy/medium/hard counts with live validation
- `QuestionPoolSelector.jsx` — link banks, show availability
- `MandatoryQuestionsSelector.jsx` — pick required questions
- `MarksAssignmentConfig.jsx` — marks per difficulty
- `GenerationPreviewModal.jsx` — preview before commit
- API client functions in `frontend/src/api/exams.js` or `client.js`
- After generate: refresh attached questions; user proceeds to Order & Marks step

**Files:**
- `frontend/src/pages/ExamBuilderPage.jsx`
- `frontend/src/components/exams/ExamAutoGenerationPanel.jsx` (new)
- `frontend/src/api/client.js`

---

#### 5.5 — Validation and error handling (0.5 days)

**Goal:** Catch bad configs early with actionable messages.

**Tasks:**
- Distribution sum must equal `questions_per_exam`
- Pool availability check per difficulty before generate
- Draft-only guard; block if exam already has questions (or confirm overwrite)
- Frontend inline errors; backend 400/422 with structured detail

**Files:**
- `backend/app/schemas/exam_questions.py`
- `frontend/src/components/exams/DifficultyDistributionConfig.jsx`

---

#### 5.6 — Testing and documentation (1 day)

**Goal:** Verify end-to-end workflow.

**Tasks:**
- Unit tests: algorithm correctness, edge cases
- Integration: auto-generate → finalize → generate variants
- Frontend tests: `ExamAutoGenerationPanel.test.jsx`
- Update `docs/PARAMETRIC_EXAM_CONSTRUCTION.md`

---

## Issue 10 — Parameter Controls

**Branch:** `fix10` (to be created)  
**Priority:** Medium  
**Effort:** 2–3 days  
**Requirements:** UR2.9, UR2.10, FR4.1, FR1.4

### Problem

`exam_construction_config` exists but lacks intuitive controls: no seed management, no edit-after-setup UI, no presets or change history.

### Goal

Add randomize/edit/manage controls for exam parameters. Best placed in **Exam Builder** and **Exam Detail**, not the variant panel.

### Acceptance criteria

- [ ] Generate/set random seed for reproducible selection
- [ ] Edit all UR2.9 parameters after initial setup (draft only)
- [ ] Real-time validation on parameter changes
- [ ] Parameter change history visible (FR1.4)
- [ ] Quick presets (e.g. "Midterm 50Q", "Final 100Q")
- [ ] Parameters locked when exam is finalized

### Sub-tasks

#### 10.1 — Randomization controls (0.5 days)

**Tasks:**
- "Generate Random Seed" button
- Display/edit seed value
- Store seed in `exam_construction_config`
- Tooltip explaining reproducibility

**Files:**
- `frontend/src/components/exams/ExamAutoGenerationPanel.jsx` (or dedicated component)
- `exam_construction_config` schema (add `randomization_seed` if missing)

---

#### 10.2 — Parameter edit UI (1 day)

**Tasks:**
- "Edit Parameters" on Exam Detail / Exam Builder
- `ExamParametersModal.jsx` with all UR2.9 fields
- Real-time validation; warn if exam has existing questions
- Disabled when finalized

**Files:**
- `frontend/src/components/exams/ExamParametersModal.jsx` (new)
- `frontend/src/pages/ExamBuilderPage.jsx`

---

#### 10.3 — Parameter management dashboard (0.5–1 day)

**Tasks:**
- `ExamParametersSummary.jsx` — current config at a glance
- Last modified timestamp and user
- Preset dropdown; reset to default
- Export/import config (optional)

---

#### 10.4 — Backend parameter management (0.5 days)

**Tasks:**
- `PATCH /exams/{id}/construction-config` — partial updates
- `GET /exams/{id}/parameter-history` — change log
- Audit logging on parameter changes (FR1.4)

**Files:**
- `backend/app/routers/exam_questions.py`

---

## Issue 14 — Export Page Break

**Branch:** `fix14` (to be created)  
**Priority:** Low  
**Effort:** 0.5–1 day  
**Requirements:** UR2.11, FR4.2, FR4.3

### Problem

Answer key may appear on the same page as the last question. Not truly print-ready; hard to distribute student copies separately.

### Goal

Automatic page break before answer key in DOCX and PDF. Optional include/exclude and separate-file export.

### Acceptance criteria

- [ ] Page break before answer key in DOCX
- [ ] Page break before answer key in PDF
- [ ] Export option: include/exclude answer key
- [ ] Export option: separate answer key file (ZIP with 2 files)
- [ ] Works for 1–100 question exams
- [ ] Print preview shows break correctly

### Sub-tasks

#### 14.1 — DOCX page break (0.25 days)

**Tasks:**
- Locate DOCX generator (`backend/app/services/exports.py` or similar)
- `doc.add_page_break()` before answer key section
- Preserve headers/footers after break

---

#### 14.2 — PDF page break (0.25 days)

**Tasks:**
- Locate PDF generator
- Force new page before answer key (ReportLab / WeasyPrint / equivalent)
- Match DOCX behavior

---

#### 14.3 — Export options (0.25 days)

**Tasks:**
- API params: `include_answer_key`, `separate_files`
- Frontend export UI: checkboxes for options
- ZIP bundle when separate files requested

**Files:**
- Export router/service
- `frontend/src/pages/ExportsPage.jsx` (or equivalent)

---

#### 14.4 — Testing (0.25 days)

**Tasks:**
- DOCX: MS Word, LibreOffice, Google Docs
- PDF: browser print preview
- Edge cases: 1-question exam, long exam, no answer key

**Files:**
- `frontend/src/tests/ExportsPage.test.jsx`

---

## Requirements Traceability

| Requirement | Issue 4 | Issue 5 | Issue 10 | Issue 14 |
|-------------|---------|---------|----------|----------|
| UR2.7 Manage variants | ★★★ | | | |
| UR2.9 Configure parameters | | ★★★ | ★★ | |
| UR2.10 Generate variants | ★★ | ★ | ★★ | |
| UR2.11 Print-ready export | | | | ★★★ |
| UR2.13 Student-variant tracking | ★★★ | | | |
| UR2.14 Answer keys per variant | ★★★ | | | |
| UR2.16 Version tracking | ★★★ | | | |
| UR2.21 Reusable templates | | ★★★ | ★ | |
| UR2.6 Link question banks | | ★★★ | | |
| FR4.1 Pool substitution / shuffle | ★ | ★★★ | ★ | |
| FR4.2 Printable documents | | | | ★★★ |
| FR4.3 DOCX and PDF export | ★ | | | ★★★ |
| FR5.1 Custom marking | | ★★★ | | |
| FR3.1 Usage tracking | | ★★ | | |
| FR1.4 Audit logging | ★★ | | ★★ | |
| FR6.2 Match responses to variant | ★★★ | | | |

★★★ = primary owner · ★★ = significant · ★ = supporting

---

## Key Files by Issue

### Issue 4
| Layer | Path |
|-------|------|
| Schema | `infrastructure/database/init/11_variant_generation_versioning.sql` |
| Service | `backend/app/services/variant_generation.py`, `variant_shuffle.py` |
| API | `backend/app/routers/exams.py` |
| Frontend | `frontend/src/components/exams/ExamVariantPanel.jsx` |
| Tests | `backend/tests/test_variant_history.py`, `frontend/src/tests/ExamVariantPanel.test.jsx` |

### Issue 5
| Layer | Path |
|-------|------|
| Schema | `infrastructure/database/init/06_exam_question_pools.sql`, `03_exams_results.sql` |
| Service | `backend/app/services/parametric_exam_construction.py` |
| API | `backend/app/routers/exam_questions.py` |
| Frontend | `frontend/src/pages/ExamBuilderPage.jsx` |
| Seed | `infrastructure/database/init/99_parametric_exam_seed.sql` |
| Docs | `docs/PARAMETRIC_EXAM_CONSTRUCTION.md` |

### Issue 10
| Layer | Path |
|-------|------|
| API | `backend/app/routers/exam_questions.py` |
| Frontend | `frontend/src/components/exams/ExamParametersModal.jsx` (new) |
| Config | `exam_construction_config` table |

### Issue 14
| Layer | Path |
|-------|------|
| Backend | Export service (DOCX + PDF generators) |
| Frontend | Export page / export options UI |
| Tests | `frontend/src/tests/ExportsPage.test.jsx` |

---

## Testing Checklist

### Issue 4
- [ ] Generate 1 variant → appears as V2
- [ ] Generate 3 more → V3, V4, V5; V2 still visible
- [ ] Preview shows shuffled questions
- [ ] Answer key validation passes/fails correctly
- [ ] Draft exam hides generate button
- [ ] Student assignments survive new generations

### Issue 5
- [ ] Link bank → configure 20Q (6 easy, 10 medium, 4 hard) → preview → generate
- [ ] Insufficient questions → clear error
- [ ] Mandatory questions always included
- [ ] Marks assigned by difficulty
- [ ] Manual builder still works
- [ ] Auto-generate → finalize → variants (UR2.10)

### Issue 10
- [ ] Same seed + params → identical selection
- [ ] Edit params on draft exam
- [ ] Params locked on finalized exam
- [ ] Preset save/load

### Issue 14
- [ ] DOCX: answer key on new page
- [ ] PDF: answer key on new page
- [ ] Exclude answer key option
- [ ] Separate files ZIP

---

## End-to-End Workflow (after all fixes)

```
1. Create exam (ExamCreatePage)
2. Exam Builder — Auto-Generate mode (Issue 5 + 10)
   a. Link question banks
   b. Set questions_per_exam + difficulty distribution
   c. (Optional) mandatory questions, marks, seed
   d. Preview selection
   e. Generate → questions attached
3. Review order & marks (manual step still available)
4. Finalize exam
5. Variant Panel (Issue 4)
   a. V1 = original exam
   b. Generate N variants → V2… added with optimal shuffle
   c. Preview / answer key per variant
6. Export (Issue 14)
   a. DOCX/PDF with page break before answer key
   b. Optional separate answer key file
7. Assign variants to students
8. Upload results → matched to correct variant (FR6.2)
```

---

## Related Documents

| Document | Purpose |
|----------|---------|
| [issue-4-variant-history-requirements.md](../issues/issue-4-variant-history-requirements.md) | Full Issue 4 spec |
| [issue-5-parametric-generation-requirements.md](../issues/issue-5-parametric-generation-requirements.md) | Full Issue 5 spec |
| [issue-10-parameter-controls.md](../issues/issue-10-parameter-controls.md) | Full Issue 10 spec |
| [issue-14-export-page-break.md](../issues/issue-14-export-page-break.md) | Full Issue 14 spec |
| [all-assigned-issues-summary.md](../issues/all-assigned-issues-summary.md) | Succinct summary |
| [QUICK_REFERENCE.md](../issues/QUICK_REFERENCE.md) | One-page cheat sheet |
| [PARAMETRIC_EXAM_CONSTRUCTION.md](../PARAMETRIC_EXAM_CONSTRUCTION.md) | Parametric service docs |
| [VARIANT_SIMPLIFICATION_SUMMARY.md](../../VARIANT_SIMPLIFICATION_SUMMARY.md) | July 10 UI simplification notes |

---

**Last updated:** July 10, 2026
