# OMR Results Import — Pull Request Description

## Summary

Implements Handmade 5 / Gabi's Optical Mark Recognition (OMR) results-import workflow. Instructors can upload a scanned OMR result CSV for a completed exam, and the API now reports every row-level validation problem in one response instead of stopping at the first invalid row.

## Requirements addressed

- **UR2.15:** Import results from optical mark recognition systems.
- **FR6.1:** Upload scanned OMR data, such as CSV files.

## What changed

- Aggregates row-level validation issues for variant identifiers, variant labels, student matching, duplicate results, and answer selections.
- Continues validating later rows after an earlier row fails.
- Preserves transactional behavior: if any row has an error, no student results are written for the upload.
- Keeps incomplete scans as warnings when a question has no selected answer.
- Returns a structured `validation_summary` containing total rows, accepted/rejected rows, error and warning counts, and the complete issue list.
- Adds regression coverage for collecting database-backed row errors and for ambiguous variant labels.

## Verification

Automated tests:

```bash
docker compose exec -T backend pytest \
  tests/test_results.py \
  tests/integration/test_results_import_versioning.py -q
```

Manual workflow steps are documented in [`docs/omr-results-import-manual-testing.md`](omr-results-import-manual-testing.md). The CSV templates in [`docs/test-data`](test-data) require replacement of the placeholder student and answer values with data from the local exam.

## Review notes

The change is limited to result-upload validation and its tests. No database migration is required.
