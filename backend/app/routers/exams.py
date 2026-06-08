"""
Exam management routes.

GET    /api/v1/exams           — list exams owned by the current user
POST   /api/v1/exams           — create a new exam (draft status)
GET    /api/v1/exams/{id}      — get exam details + variant summary
PATCH  /api/v1/exams/{id}      — update title, description, or status
DELETE /api/v1/exams/{id}      — delete a draft exam

POST   /api/v1/exams/{id}/publish   — transition status draft → published
POST   /api/v1/exams/{id}/close     — transition status published → closed

Implementation notes:
- Only the exam owner (or an administrator) may mutate an exam
- Status transitions are one-way: draft → published → closed
- Publishing triggers the worker to generate exam_variants
"""
from fastapi import APIRouter

router = APIRouter(prefix="/exams", tags=["exams"])


# TODO: implement exam CRUD endpoints
# TODO: implement publish / close actions
