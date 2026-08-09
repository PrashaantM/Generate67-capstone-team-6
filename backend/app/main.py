import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import (
    admin,
    admin_retention,
    analysis,
    auth,
    courses,
    exam_questions,
    exam_presets,
    exams,
    exports,
    instructor_dashboard,
    question_bank_export,
    question_bank_shares,
    question_banks,
    question_labels,
    questions,
    reports,
    results,
    roster,
    variant_assignments,
)
from app.database import close_db_pool, create_db_pool, get_pool

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(
        "MCQ Exam Management Platform API starting — environment=%s",
        os.getenv("ENVIRONMENT", "development"),
    )

    from app.services.email_service import validate_email_config
    from app.services.god_admin import validate_god_admin_config, validate_god_admin_user

    validate_god_admin_config()
    validate_email_config()

    await create_db_pool()
    async with get_pool().acquire() as conn:
        await validate_god_admin_user(conn)

    try:
        yield
    finally:
        await close_db_pool()
        logger.info("MCQ Exam Management Platform API shutting down")


app = FastAPI(
    title="MCQ Exam Management Platform",
    description=(
        "REST API for MCQ exam creation, variant generation, "
        "result import, and analytics."
    ),
    version="1.0.0",
    docs_url="/api/v1/docs",
    redoc_url="/api/v1/redoc",
    openapi_url="/api/v1/openapi.json",
    lifespan=lifespan,
)

# CORS origins are read from the environment so local dev, staging, and
# production each use the correct frontend URL without code changes.
_cors_origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


app.include_router(auth.router,      prefix="/api/v1")
app.include_router(admin.router,     prefix="/api/v1")
app.include_router(admin_retention.router, prefix="/api/v1")
app.include_router(exams.router,     prefix="/api/v1")
app.include_router(variant_assignments.router, prefix="/api/v1")
app.include_router(exam_questions.router, prefix="/api/v1")
app.include_router(exam_presets.router, prefix="/api/v1")
app.include_router(exam_presets.exam_router, prefix="/api/v1")
app.include_router(roster.router,    prefix="/api/v1")
app.include_router(question_bank_shares.router, prefix="/api/v1")
app.include_router(question_banks.router, prefix="/api/v1")
app.include_router(question_bank_export.router, prefix="/api/v1")
app.include_router(questions.router,      prefix="/api/v1")
app.include_router(question_labels.router, prefix="/api/v1")
app.include_router(reports.router,        prefix="/api/v1")
app.include_router(results.router,        prefix="/api/v1")
app.include_router(courses.router,   prefix="/api/v1")
app.include_router(analysis.router, prefix="/api/v1")
app.include_router(exports.router,  prefix="/api/v1")
app.include_router(instructor_dashboard.router, prefix="/api/v1")


@app.get("/health", tags=["System"])
async def health_check() -> dict:
    """Liveness probe used by Docker and load balancers."""
    return {"status": "healthy", "service": "backend"}


@app.get("/api/v1/status", tags=["System"])
async def api_status() -> dict:
    """Readiness probe and version endpoint consumed by the frontend."""
    return {
        "status": "operational",
        "version": "1.0.0",
        "environment": os.getenv("ENVIRONMENT", "development"),
        "service": "mcq-exam-management-platform",
    }
