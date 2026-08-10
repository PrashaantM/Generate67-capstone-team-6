from datetime import datetime

from pydantic import BaseModel, Field


class VariantAssignmentUpsert(BaseModel):
    variant_id: int = Field(..., ge=1)


class VariantAssignmentResponse(BaseModel):
    assignment_id: int
    exam_id: int
    student_id: int
    anonymous_id: str
    student_number: str | None
    first_name: str | None = None
    last_name: str | None = None
    variant_id: int
    variant_label: str
    version_number: int | None = None
    assigned_at: datetime
