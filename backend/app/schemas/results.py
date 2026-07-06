from pydantic import BaseModel


class ResultImportResponse(BaseModel):
    exam_id: int
    upload_id: int
    file_name: str
    status: str
    students_imported: int
    responses_imported: int
    analyze_url: str