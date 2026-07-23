"""
Database connection pool for PostgreSQL.
"""

import os
from typing import AsyncGenerator

import asyncpg
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if DATABASE_URL:
    DATABASE_URL = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://", 1)

if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL environment variable is not set")


_pool: asyncpg.Pool | None = None


async def create_db_pool() -> None:
    """
    Creates the PostgreSQL connection pool when the FastAPI app starts.
    """
    global _pool
    _pool = await asyncpg.create_pool(
        DATABASE_URL,
        min_size=1,
        max_size=10,
    )

    from app.migrations import run_pending_migrations

    await run_pending_migrations(_pool)


async def close_db_pool() -> None:
    """
    Closes the PostgreSQL connection pool when the FastAPI app shuts down.
    """
    global _pool

    if _pool is not None:
        await _pool.close()
        _pool = None


def get_pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database connection pool has not been initialized")
    return _pool


async def get_db() -> AsyncGenerator[asyncpg.Connection, None]:
    """
    Provides one database connection from the shared pool for each request.
    """
    if _pool is None:
        raise RuntimeError("Database connection pool has not been initialized")

    async with _pool.acquire() as connection:
        yield connection
