"""Unit tests for UR2.20 course access helpers."""

import pytest
from fastapi import HTTPException

from app.services.course_access import ensure_course_owner


def test_ensure_course_owner_allows_creator():
    ensure_course_owner({"created_by_user_id": 4}, 4)


def test_ensure_course_owner_blocks_co_instructor():
    with pytest.raises(HTTPException) as exc_info:
        ensure_course_owner({"created_by_user_id": 4}, 9)

    assert exc_info.value.status_code == 404
    assert exc_info.value.detail == "Course not found"
