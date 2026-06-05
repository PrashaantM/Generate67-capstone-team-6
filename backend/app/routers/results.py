"""
Exam results and analytics routes.

POST /api/v1/exams/{id}/results/upload  — upload a CSV of student results
GET  /api/v1/exams/{id}/results         — list all results for an exam
GET  /api/v1/exams/{id}/analytics       — return aggregated score statistics

Implementation notes:
- CSV upload uses python-multipart; validate columns before inserting
- Score is computed server-side by comparing answers against the variant's answer_key
- Analytics are pre-computed by the worker; this route reads the cache table
"""
from fastapi import APIRouter

router = APIRouter(prefix="/exams", tags=["results"])


# TODO: implement CSV upload endpoint
# TODO: implement results listing endpoint
# TODO: implement analytics endpoint