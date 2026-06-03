# ─── Stage: base ─────────────────────────────────────────────────────────────
# python:3.12-slim gives us a minimal Debian image with Python 3.12.
# The slim variant omits test suites and docs (~60 MB smaller than full).
FROM python:3.12-slim AS base

# PYTHONDONTWRITEBYTECODE: prevents .pyc files cluttering the image layer.
# PYTHONUNBUFFERED: sends stdout/stderr straight to the Docker log driver.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# libpq-dev: C client library required by asyncpg / psycopg2.
# curl:      used by the HEALTHCHECK instruction below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev \
        curl \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies in a separate layer so Docker's build cache reuses
# this step when only source files change (not requirements.txt).
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ─── Stage: development ───────────────────────────────────────────────────────
# Source is mounted via docker-compose volume so --reload picks up changes.
FROM base AS development

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

# ─── Stage: production ────────────────────────────────────────────────────────
# Copies source once and runs multiple uvicorn workers for throughput.
# A non-root user limits blast radius if the container is compromised.
FROM base AS production

COPY . .

# Create a non-root system user to run the application.
RUN addgroup --system appgroup \
    && adduser --system --ingroup appgroup --no-create-home appuser

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# --workers 4: rule of thumb is (2 × CPU cores) + 1.
# Adjust via an env var or Kubernetes replica count in production.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
