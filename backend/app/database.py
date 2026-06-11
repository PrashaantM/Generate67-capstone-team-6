"""
Connects Python to SQL.
"""

import os
from typing import AsyncGenerator

import asyncpg
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL environment variable is not set")


async def get_db() -> AsyncGenerator[asyncpg.Connection, None]:
    connection = await asyncpg.connect(DATABASE_URL)

    try:
        yield connection
    finally:
        await connection.close()