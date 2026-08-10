# STAGE: BASE
#   Shared foundation for all worker/runtime environments.
#   Installs Python dependencies and system libraries required by the app.

FROM python:3.12-slim AS base




# Python runtime configuration:

#   PYTHONDONTWRITEBYTECODE=1  Prevents generation of .pyc files.
#                              Keeps container filesystem clean and ephemeral.

#   PYTHONUNBUFFERED=1         Ensures logs are streamed directly to stdout
#                              without buffering (important for Docker logs).

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1




# Set working directory inside container.

WORKDIR /app




# Install system dependencies required for PostgreSQL connectivity.

#   libpq-dev     Provides PostgreSQL client headers required by asyncpg
#                 for native protocol compilation and performance.

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev \
    && rm -rf /var/lib/apt/lists/*




# Install Python dependencies.

#   requirements.txt is copied first to enable Docker layer caching.
#   pip install only re-runs when dependencies change.

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt










# STAGE: DEVELOPMENT
#   Lightweight runtime used for local development.
#   Code is mounted via docker-compose volume, not baked into image.

FROM base AS development



# Entry point for development mode.

#   Runs the application directly using Python module execution.
#   Suitable for debugging and iterative development.

CMD ["python", "-m", "worker_app.main"]










# STAGE: PRODUCTION
#   Secure runtime used for deployment environments.

FROM base AS production



# Copy full application source into container image.

#   Required because production does not rely on bind mounts.
#   Ensures immutable, reproducible builds.

COPY . .



# Create non-root user for security isolation.

#   Running as non-root reduces risk if container is compromised.
#   Limits file system and process-level permissions.

RUN addgroup --system appgroup \
    && adduser --system --ingroup appgroup --no-create-home appuser

USER appuser




# Start application.

#   Uses module execution so Python resolves imports consistently.
#   Later replace with Celery worker command when task queue is introduced.

CMD ["python", "-m", "worker_app.main"]
