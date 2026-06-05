"""
Question bank and question routes.

GET    /api/v1/banks                    — list question banks owned by current user
POST   /api/v1/banks                    — create a new question bank
DELETE /api/v1/banks/{bank_id}          — delete an empty question bank

GET    /api/v1/banks/{bank_id}/questions         — list questions in a bank
POST   /api/v1/banks/{bank_id}/questions         — add a question to a bank
PUT    /api/v1/banks/{bank_id}/questions/{id}    — replace a question
DELETE /api/v1/banks/{bank_id}/questions/{id}    — delete a question

Implementation notes:
- options field is JSONB: store as a list of strings, e.g. ["A text", "B text", ...]
- correct_option is a 0-based index into the options list
- A bank cannot be deleted while any exam references it
"""
from fastapi import APIRouter

router = APIRouter(prefix="/banks", tags=["questions"])


# TODO: implement bank CRUD endpoints
# TODO: implement question CRUD endpoints
