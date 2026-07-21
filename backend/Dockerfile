# STAGE 1: BASE
#   Sets up the shared foundation that both dev and prod will use.
#   (installing Python and everything the app needs to run) 

FROM python:3.12-slim AS base




# Two Python housekeeping flags:

#   PYTHONDONTWRITEBYTECODE=1  Skips creating .pyc bytecode cache files.
#                              These are useless inside a container since nothing persists between builds anyway.

#   PYTHONUNBUFFERED=1         Forces Python to flush print()/logging output immediately rather than batching it.
#                              IMPORTANT so logs show up in `docker logs` in real time.

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1



# All our work happens in /app inside the container.
WORKDIR /app



# Install two system-level tools we need before touching Python.

#   libpq-dev                   The PostgreSQL C client library. asyncpg and psycopg2 compile
#                               native extensions against it at install time, so it must exist before `pip install`.

#   curl                        Needed later by the HEALTHCHECK command to ping /health.

#   --no-install-recommends     keeps the image lean by skipping suggested but non-essential packages.

#   The final `rm -rf`          clears apt's package cache out of this layer.

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpq-dev \
        curl \
    && rm -rf /var/lib/apt/lists/*



# Copy the dependency list first, install it, then copy our code. Follow this order.

# Docker caches each RUN/COPY as a layer. 
# By copying requirements.txt alone before the rest of the source code, the `pip install` layer only re-runs when
# requirements.txt actually changes, not every time we edit a .py file. This can save minutes on repeated builds.


#   --no-cache-dir tells pip not to store a local download cache inside the image,
#   which would just waste space since the image is immutable.

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt



# Bake the forward-only SQL migrations into the image at the same path
# app/migrations.py looks for first. The production image has no bind mount,
# so unlike local dev (where ./infrastructure is mounted read-only by
# docker-compose), this COPY is the only way those files reach the container
# — without it, run_pending_migrations() silently warns and skips on startup.
COPY infrastructure/database/migrations /infrastructure/database/migrations










#  STAGE 2: DEVELOPMENT
#  A version of the image designed for working on the code locally. 
#  Source files are NOT baked in; instead they're mounted from your laptop so edits show up instantly.

FROM base AS development



# Tell Docker that the app listens on 8000.
# EXPOSE is documentation, not a firewall rule. 
# The port still needs to be published with -p 8000:8000 or in docker-compose.

EXPOSE 8000



# Periodically verify that the application is healthy.

#   --interval=15s      Run the check every 15 seconds.
#   --timeout=5s        Allow up to 5 seconds for a response.
#   --start-period=20s  Ignore failures during the initial startup period.
#   --retries=3         Mark the container unhealthy after three
#                       consecutive failures.

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1



# Start the development server with automatic reload enabled.

#   --reload watches the filesystem for changes and restarts the
#   application automatically when source files are modified.
#   This is useful during development but should not be used in
#   production environments due to additional overhead.

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]










#  STAGE 3: PRODUCTION

#  The version that actually ships. 
# Source code is baked in,
# multiple worker processes handle traffic, 
# and we tighten security by not running as root.

FROM base AS production



# Copy the application source code into the production image.

#   Everything not excluded by .dockerignore is copied.
#   Ensure .dockerignore excludes items such as .git, .env,
#   virtual environments, and __pycache__ directories to avoid
#   unnecessary image bloat.

COPY backend/ .



# Create a non-root user for running the application.

#   addgroup --system           Creates a system group.
#   adduser --system            Creates a system user account.
#   --ingroup appgroup          Associates the user with the group.
#   --no-create-home            Avoids creating an unnecessary home directory and slightly reduces the container attack surface.

RUN addgroup --system appgroup \
    && adduser --system --ingroup appgroup --no-create-home appuser

USER appuser



# Tell Docker that the application listens on port 8000.

#   This is informational only and does not publish the port.

EXPOSE 8000



# Periodically verify that the production application is healthy.

#   Production uses a longer interval and startup grace period to
#   reduce false positives during deployments and cold starts.

#   --interval=30s      Run the check every 30 seconds.
#   --timeout=5s        Allow up to 5 seconds for a response.
#   --start-period=30s  Ignore failures during startup.
#   --retries=3         Mark the container unhealthy after three
#                       consecutive failures.

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1



# Start the production server using multiple worker processes.

#   --workers 4 launches four independent worker processes to
#   handle requests concurrently.

#   This follows a common rule of thumb for I/O-bound workloads.
#   In orchestrated environments such as Kubernetes, it is often
#   preferable to run a single worker per container and scale
#   horizontally using additional replicas.

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]