# API Response, Error, and Query Contract

This document records the MVP backend contract established for issues #329 and
#332. Existing response shapes remain backward-compatible with current
frontend callers.

## Empty workflow states

Valid parent resources with no child data return successful empty responses:

- course with no offerings: `200 []`
- offering with no roster entries: `200 []`
- question bank with no questions: `200 []`
- exam with no attached questions: `200 []`
- exam with no generated variants: `200 []`
- analysis before result upload: `200` with zero-value summary fields and empty
  `questions` and `variants` arrays
- similarity analysis before variants/results: `200` with zero counts, zero
  similarity, and an empty `questions` array

A missing or non-owned parent resource still returns `404`.

## Exam reverse lookup and pagination

`GET /api/v1/exams` supports these optional query parameters:

| Parameter | Meaning |
|---|---|
| `status` | Filter by supported exam status |
| `course_id` | Return exams connected through offerings for one owned course |
| `offering_id` | Return exams for one course offering |
| `limit` | Opt-in result limit, from 1 through 200 |
| `offset` | Number of ordered rows to skip, minimum 0 |

The response remains a JSON array. Omitting `limit` preserves the existing
unpaginated MVP behavior. Invalid bounds return FastAPI's standard `422`
validation response.

Examples:

    GET /api/v1/exams
    GET /api/v1/exams?status=finalized
    GET /api/v1/exams?course_id=7
    GET /api/v1/exams?offering_id=9
    GET /api/v1/exams?limit=50&offset=100

## Fatal API errors

Ordinary fatal endpoint failures use FastAPI's established response shape:

    {
      "detail": "Human-readable message"
    }

FastAPI request-schema validation continues to use its standard structured
`422` detail array.

## CSV import errors

### Roster import

Roster CSV failures return `400` with a structured response under `detail`:

    {
      "detail": {
        "added": 0,
        "errors": [
          {
            "row": 2,
            "message": "Description of the row or file error"
          }
        ]
      }
    }

Validation completes before persistence. A failed import reports `added: 0`.

### Question import

Question CSV failures return `400` with the import response as the body:

    {
      "added": 0,
      "errors": [
        {
          "row": 2,
          "message": "Description of the row or file error"
        }
      ]
    }

Validation completes before the import transaction begins.

### Result import

Result CSV import is atomic and does not support partial row success.
File-level and row-level failures return:

    {
      "detail": "Row 2: Human-readable validation message."
    }

The message identifies the row where applicable. Any failure rolls back the
entire result import.

## Compatibility decision

The MVP does not introduce a new global error envelope because doing so would
break current frontend consumers. These existing endpoint-specific formats
are considered stable until a separately coordinated API-version change.
