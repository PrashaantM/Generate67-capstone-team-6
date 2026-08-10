import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from jose import JWTError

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
    grading,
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
from app.auth_utils import decode_token
from app.database import close_db_pool, create_db_pool, get_pool
from app.jwt_utils import secret_key
from app.services.legal_notice import (
    LEGAL_NOTICE_REQUIRED_DETAIL,
    has_accepted_current_legal_notice,
)

# Authenticated auth-flow paths that must work before notice acceptance.
_LEGAL_NOTICE_EXEMPT_PREFIXES = (
    "/api/v1/auth/login",
    "/api/v1/auth/password-reset",
    "/api/v1/auth/account-activation",
    "/api/v1/auth/legal-notice/accept",
    "/api/v1/docs",
    "/api/v1/redoc",
    "/api/v1/openapi.json",
    "/api/v1/status",
)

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


@app.middleware("http")
async def enforce_legal_notice_acceptance(request: Request, call_next):
    """
    DB-authoritative gate so a bearer token cannot use the app until the
    current Legal & Privacy Notice version has been accepted.
    """
    path = request.url.path
    if not path.startswith("/api/v1/") or any(
        path == prefix or path.startswith(f"{prefix}/")
        for prefix in _LEGAL_NOTICE_EXEMPT_PREFIXES
    ):
        return await call_next(request)

    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.lower().startswith("bearer "):
        return await call_next(request)

    token = auth_header.split(" ", 1)[1].strip()
    try:
        payload = decode_token(token, secret_key)
        user_id = int(payload["sub"])
    except (JWTError, KeyError, TypeError, ValueError):
        # Invalid tokens are rejected by route-level auth, not this gate.
        return await call_next(request)

    async with get_pool().acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT legal_notice_accepted_at, legal_notice_version
            FROM "user"
            WHERE user_id = $1
            """,
            user_id,
        )

    if row is None or not has_accepted_current_legal_notice(
        row["legal_notice_accepted_at"],
        row["legal_notice_version"],
    ):
        return JSONResponse(
            status_code=403,
            content={"detail": LEGAL_NOTICE_REQUIRED_DETAIL},
        )

    return await call_next(request)


# CORS origins are read from the environment so local dev, staging, and
# production each use the correct frontend URL without code changes.
_cors_origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]

# Registered last on purpose: Starlette wraps middleware in reverse
# registration order, so adding CORS after the legal-notice gate makes CORS the
# outermost layer. Any short-circuit response from the gate (the 403 above)
# then still passes back out through CORS and gets Access-Control-Allow-Origin.
# Registered before the gate, that 403 reaches the browser without CORS headers,
# the browser blocks it, and the SPA sees a network error instead of the 403 it
# redirects on. Pinned by tests/test_legal_notice.py.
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
app.include_router(grading.router,  prefix="/api/v1")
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
