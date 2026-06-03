# ─── Stage: base ─────────────────────────────────────────────────────────────
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# libpq-dev is required by asyncpg for native PostgreSQL protocol support.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ─── Stage: development ───────────────────────────────────────────────────────
# Source is bind-mounted via docker-compose so code changes are reflected
# without rebuilding. Python's import caching means a container restart
# is still needed for module-level changes.
FROM base AS development

CMD ["python", "-m", "app.main"]

# ─── Stage: production ────────────────────────────────────────────────────────
# Non-root user reduces privilege escalation risk.
# When Celery/RQ is integrated, swap CMD for `celery -A app.celery worker`.
FROM base AS production

COPY . .

RUN addgroup --system appgroup \
    && adduser --system --ingroup appgroup --no-create-home appuser

USER appuser

CMD ["python", "-m", "app.main"]
