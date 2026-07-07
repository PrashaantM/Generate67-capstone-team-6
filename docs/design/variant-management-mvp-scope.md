# Variant Management MVP Scope (UR2.7)

**Issue:** #291  
**Requirement:** UR2.7 — Instructor must be able to add/edit/manage exam variants from a course.  
**Owners:** Thanmay Gopal, Ishaan Singh Yadav  
**Status:** Confirmed for Feature Set #1 MVP (July 7, 2026)

---

## Summary

For MVP, **manage variant** means instructors can generate, review, regenerate, export, and assign exam variants. It does **not** mean manually editing generated question order, answer labels, or variant contents in place.

This matches our design document (`docs/design/design.md`), which states that once a variant is generated, question order and answer mappings should not be edited directly.

---

## MVP scope: supported instructor actions

| Action | UI | API | Notes |
|--------|----|-----|-------|
| Generate variants | Exam Detail → Exam Variants | `POST /api/v1/exams/{exam_id}/generate-variants` | Requires finalized exam with questions |
| List variants | Exam Variants table | `GET /api/v1/exams/{exam_id}/variants` | Shows label, status, generated time |
| Preview variant paper | Preview button | `GET /api/v1/exams/{exam_id}/variants/{variant_id}` | Student facing view only (no correct answers) |
| Regenerate all variants | Regenerate button | `PATCH /api/v1/exams/{exam_id}/variants` | Replaces entire variant set safely |
| Export PDF/DOCX | Exports page | `GET /api/v1/exports/{exam_id}/variants/{variant_id}/pdf` / `docx` | Print ready artifacts |
| Assign students to variants | Variant Assignments panel | `PUT/DELETE /api/v1/exams/{exam_id}/variant-assignments/{student_id}` | Requires roster + generated variants |

---

## Out of scope for MVP

The following are **not** required for UR2.7 in Feature Set #1:

- Manual edit of a single variant's question order after generation
- Manual edit of answer option labels on an existing variant
- Inline rename of variant labels after generation
- Per question swaps within one variant without full regeneration

If instructors need different variant content, they should use **Regenerate** (full replacement) or update the base exam questions while the exam is still in draft, then regenerate.

---

## Answer key consistency

- Variant structure is created atomically during generation/regeneration.
- Preview endpoints intentionally omit correct answer metadata so the instructor view matches the student paper.
- Answer keys are derived from stored `variant_answer_option` rows at export time, so regenerating replaces both student papers and answer mappings together.
- Partial manual edits would risk mismatches between exported exams, answer keys, and uploaded results. That is why they are excluded from MVP.

---

## Post MVP considerations

Future enhancements (not blocking July 7 demo):

- Variant status workflow (`generated` → `finalized` → `exported`) with explicit UI controls
- Controlled single variant edits with validation and answer key re sync
- Audit logging for variant regeneration events

---

## Acceptance mapping (Issue #291)

- [x] Team documents what edit/manage variant means for MVP (this file)
- [x] Supported management actions are available in UI and API
- [x] Manual content edit endpoints are not exposed (tests in `test_variant_management_scope.py`)
- [x] Answer key consistency preserved by regeneration only workflow
