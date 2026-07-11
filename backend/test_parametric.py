#!/usr/bin/env python3
"""Test script for parametric exam construction"""
import asyncio
import asyncpg
import os
import sys

# Add backend to path
sys.path.insert(0, '/app')

from app.services.parametric_exam_construction import construct_exam_from_pool


async def test_construction():
    db_url = os.getenv('DATABASE_URL', 'postgresql://mcq_user:team6ExamForge@db:5432/mcq_platform')
    conn = await asyncpg.connect(db_url)
    try:
        print("Testing parametric exam construction for Exam ID 5...")
        result = await construct_exam_from_pool(conn, 5)
        print("\n=== SUCCESS ===")
        print(f"Exam ID: {result['exam_id']}")
        print(f"Questions Added: {result['questions_added']}")
        print(f"Mandatory Questions: {result['mandatory_questions']}")
        print(f"Difficulty Breakdown: {result['difficulty_breakdown']}")
        print(f"Total Questions: {result['total_questions']}")
        
        # Verify in database
        count_row = await conn.fetchrow(
            "SELECT COUNT(*) as total FROM exam_question WHERE exam_id = $1",
            5
        )
        print(f"\nVerification: {count_row['total']} questions in exam_question table")
        
    except Exception as e:
        print(f"\n=== ERROR ===")
        print(f"{type(e).__name__}: {e}")
        import traceback
        traceback.print_exc()
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(test_construction())
