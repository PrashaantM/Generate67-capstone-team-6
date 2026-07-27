# OMR Results Import — Manual Test Guide

Use this checklist on a local Docker environment. The upload endpoint is available at `POST /api/v1/results/exams/{exam_id}/upload` and accepts CSV files only.

## Prerequisites

1. Start the application:

   ```bash
   docker compose up -d --build
   ```

2. Sign in as an instructor who owns the course.
3. Create or select an exam with at least two questions, generate at least one variant, and mark the exam **Completed** so results uploads are enabled.
4. Ensure the exam offering has at least two roster students. Record their student numbers, names, and emails. Record the printed answer labels for the selected variant's questions.
5. Record the exam ID and variant label from the exam/results page. The CSV question columns must be named `q1`, `q2`, and so on.

## Test 1 — Valid OMR upload

1. Copy `docs/test-data/omr-results-valid-template.csv` to a temporary file.
2. Replace every `REPLACE_*` value with the real exam roster and answer data. Keep the header unchanged.
3. Open the exam's Results page and upload the file.
4. Confirm the request succeeds with a processed status and the expected number of imported students and responses.
5. Confirm the students appear in the results view and that their scores match the selected answer labels.
6. Open upload history and confirm the file is listed as processed.

## Test 2 — All row errors are reported together

1. Copy `docs/test-data/omr-results-multiple-errors-template.csv` to a temporary file.
2. Replace the first row's student data with a real roster student. Keep its non-numeric variant label (`A`) to trigger `invalid_variant_label`.
3. Replace the second row's student number with a value not on the roster and keep variant label `999` to trigger variant and student errors.
4. Replace the third row with a real student who already has a result from Test 1 to trigger `duplicate_result`.
5. Upload the file.
6. Confirm the response is a validation failure and lists issues for all three data rows, including `invalid_variant_label`, `variant_mismatch` (or the applicable variant error), `unrecognized_student`, and `duplicate_result`.
7. Confirm no new student results were created and the upload is recorded as failed.

## Test 3 — Incomplete scan warning

1. Start with a valid row and leave one question cell empty, for example `q2`.
2. Upload the CSV.
3. Confirm the upload succeeds while reporting an `incomplete_scan` warning for that row/question.
4. Confirm the blank response does not create a selected answer.

## Test 4 — Access and file guards

Verify each condition produces a clear failure without writing results:

- Upload a non-CSV file.
- Upload results for an exam owned by another instructor.
- Upload while the exam is not completed, or its course/offering/exam is archived.
- Upload a CSV with missing required headers or malformed question columns.

## Automated checks

Run the focused backend tests:

```bash
docker compose exec -T backend pytest \
  tests/test_results.py \
  tests/integration/test_results_import_versioning.py -q
```

For the full backend suite:

```bash
docker compose exec -T backend pytest -q
```
