"""
Backward-compatible wrapper around exam_auto_generation.

Prefer importing from app.services.exam_auto_generation for new code.
"""

from __future__ import annotations

import random
from typing import Any

import asyncpg

from app.services.exam_auto_generation import (
    InsufficientQuestionsError,
    auto_generate_exam_questions,
    clear_non_mandatory_questions,
)

__all__ = [
    "InsufficientQuestionsError",
    "auto_generate_exam_questions",
    "clear_non_mandatory_questions",
    "construct_exam_from_pool",
]


async def construct_exam_from_pool(
    db: asyncpg.Connection,
    exam_id: int,
    *,
    rng: random.Random | None = None,
) -> dict[str, Any]:
    seed = rng.randint(0, 2**31 - 1) if rng is not None else None
    return await auto_generate_exam_questions(db, exam_id, seed=seed)
