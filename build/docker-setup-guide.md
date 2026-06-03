# Docker Setup Guide

> Target audience: student developers joining the MCQ Exam Management Platform team.
> Goal: clone the repository and have a fully running local environment in under 10 minutes.

---

## Purpose

Docker Compose orchestrates four isolated containers that together form the complete platform.
Every developer runs the **same environment** regardless of their operating system, eliminating
"works on my machine" problems. You do not need Python, Node, or PostgreSQL installed on your
host machine — Docker manages all of that inside containers.

---

## Architecture Diagram

```
 Browser
    │  HTTP :5173
    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                           mcq_network (bridge)                       │
│                                                                      │
│  ┌─────────────────┐   HTTP :8000   ┌─────────────────────────────┐ │
│  │   frontend      │ ──────────────►│         backend             │ │
│  │  React + Vite   │                │  FastAPI  │  JWT Auth       │ │
│  │  port 5173      │                │  REST API │  Business Logic │ │
│  └─────────────────┘                └────────────────┬────────────┘ │
│                                                      │ SQL (asyncpg) │
│  ┌─────────────────┐   SQL (asyncpg) ┌──────────────▼────────────┐ │
│  │    worker       │ ───────────────►│           db               │ │
│  │  Background     │                 │  PostgreSQL 16             │ │
│  │  Processing     │                 │  port 5432                 │ │
│  └─────────────────┘                 └───────────────────────────┘ │
│                                              │ named volume          │
│                                       postgres_data                  │
└─────────────────────────────────────────────────────────────────────┘
```

**Communication paths:**
- `browser → frontend` — Vite dev server serves the React SPA.
- `frontend → backend` — REST API calls using the URL from `VITE_API_URL`.
- `backend → db` — Async SQL via asyncpg; connection string from `DATABASE_URL`.
- `worker → db` — Same connection string; worker reads jobs, writes results.
- `frontend ↛ db` — The database is **never** directly accessible from the browser.

---

## Prerequisites

| Tool | Minimum version | Install |
|---|---|---|
| Docker Desktop | 4.x | https://www.docker.com/products/docker-desktop |
| Git | any | https://git-scm.com |

That is all. Node, Python, and PostgreSQL are managed inside containers.

> **Windows users:** enable WSL 2 integration in Docker Desktop settings.

---

## Initial Setup

Run these steps once after cloning:

**1. Clone the repository**
```bash
git clone https://github.com/UBCO-COSC499-S2026/capstone-team-6.git
cd capstone-team-6
```

**2. Switch to the correct branch**
```bash
git checkout dev
git pull origin dev
```

**3. Create your local environment file**
```bash
cp .env.example .env
```

Open `.env` in your editor and replace every `CHANGE_ME` value:

| Variable | What to put |
|---|---|
| `POSTGRES_PASSWORD` | Any strong password, e.g. `myDevPassword123!` |
| `DATABASE_URL` | Replace the same password in the connection string |
| `JWT_SECRET_KEY` | Run: `python -c "import secrets; print(secrets.token_hex(32))"` |

Leave `ENVIRONMENT=development` for local work.

**4. Build and start all services**
```bash
docker compose up --build
```

The first run downloads base images and installs dependencies — expect 3–5 minutes.
Subsequent starts are fast because Docker caches the build layers.

**5. Verify everything is running**

Open these URLs in your browser:

| Service | URL |
|---|---|
| Frontend (React) | http://localhost:5173 |
| Backend API docs | http://localhost:8000/api/v1/docs |
| Backend health | http://localhost:8000/health |

---

## First Run Checklist

- [ ] `docker compose ps` shows all four containers as `Up` or `healthy`
- [ ] http://localhost:8000/health returns `{"status":"healthy","service":"backend"}`
- [ ] http://localhost:5173 loads without a blank page or network error
- [ ] `docker compose logs db` shows no `FATAL` errors

---

## Common Commands

### Start services
```bash
# Start all services (foreground — logs stream to terminal)
docker compose up

# Start all services in the background (detached mode)
docker compose up -d

# Start and rebuild images (use after changing Dockerfile or requirements.txt)
docker compose up --build
```

### Stop services
```bash
# Stop containers but keep volumes and the network
docker compose stop

# Stop and remove containers, network (data volumes are preserved)
docker compose down

# Stop, remove containers AND volumes (resets the database — destructive!)
docker compose down -v
```

### Build images
```bash
# Rebuild a single service image without starting it
docker compose build backend

# Rebuild all images without cache
docker compose build --no-cache
```

### View logs
```bash
# Stream logs from all services
docker compose logs -f

# Stream logs from one service only
docker compose logs -f backend

# Show the last 50 lines from the worker
docker compose logs --tail=50 worker
```

### Inspect running containers
```bash
# List containers and their status
docker compose ps

# Show resource usage (CPU, memory)
docker stats
```

### Run commands inside a container
```bash
# Open a shell in the backend container
docker compose exec backend bash

# Run a one-off Python script inside the backend
docker compose exec backend python -c "print('hello')"

# Open psql inside the database container
docker compose exec db psql -U mcq_user -d mcq_platform

# Install a Python package without rebuilding (dev only — add to requirements.txt too)
docker compose exec backend pip install some-package
```

### Volumes and networking
```bash
# List all Docker volumes (including postgres_data)
docker volume ls

# Inspect the database volume
docker volume inspect capstone-team-6_postgres_data

# List Docker networks
docker network ls

# Inspect the project network
docker network inspect capstone-team-6_mcq_network
```

---

## Development Workflow

### Editing backend or worker code

The `backend/` and `worker/` directories are **bind-mounted** into their containers.
Every time you save a Python file:
- The backend auto-reloads because uvicorn runs with `--reload`.
- The worker requires a container restart: `docker compose restart worker`.

### Editing frontend code

The `frontend/` directory is bind-mounted. Vite's Hot Module Replacement (HMR)
updates the browser automatically — no restart required.

### Adding a Python dependency

1. Add the package and pinned version to `backend/requirements.txt` (or `worker/requirements.txt`).
2. Rebuild the affected service: `docker compose build backend`.
3. Restart: `docker compose up -d backend`.

### Adding a frontend dependency

```bash
# Run npm inside the container so it uses the correct Node version
docker compose exec frontend npm install some-package
```

Then add the package to `frontend/package.json` so it is installed during image builds.

### Resetting the database

```bash
# Remove the named volume (all data is lost — dev only)
docker compose down -v

# Restart — PostgreSQL will re-run 01_schema.sql and 02_seed.sql
docker compose up
```

### Running backend tests

```bash
docker compose exec backend pytest tests/ -v
```

---

## Troubleshooting

### `docker compose up` fails immediately with "port already in use"

Another process is using port 5432, 8000, or 5173.

```bash
# Find what is using port 5432
lsof -i :5432
```

Either stop the conflicting process or change the host-side port in `docker-compose.yml`
(e.g., `"5433:5432"` for the db service).

---

### Backend shows `FATAL: password authentication failed for user "mcq_user"`

Your `.env` `DATABASE_URL` password does not match `POSTGRES_PASSWORD`.
Fix both values to be identical, then:

```bash
docker compose down -v   # wipe old volume with wrong credentials
docker compose up --build
```

---

### Frontend shows `Network Error` when calling the API

Check that `VITE_API_URL=http://localhost:8000` in your `.env` and that the backend
container is healthy: `docker compose ps`.

---

### Changes to Python files are not picked up

- **Backend:** uvicorn `--reload` should handle this. If it does not, restart:
  `docker compose restart backend`.
- **Worker:** always requires a restart: `docker compose restart worker`.

---

### `docker compose build` is very slow

The first build must download base images. Subsequent builds use the layer cache.
If you are rebuilding unexpectedly slowly, make sure `requirements.txt` is not
changing on every build (avoid dynamic version specifiers like `fastapi>=0.100`).

---

### Container exits immediately with code 1

```bash
docker compose logs <service-name>
```

Look for the last error line. Common causes: missing `.env` variable, database not
yet healthy when the service started, or a Python import error.

---

## Environment Variables Reference

| Variable | Service | Purpose |
|---|---|---|
| `POSTGRES_DB` | db | Database name created on first start |
| `POSTGRES_USER` | db | PostgreSQL superuser for the project |
| `POSTGRES_PASSWORD` | db | Password for `POSTGRES_USER` |
| `DATABASE_URL` | backend, worker | Full async connection string |
| `JWT_SECRET_KEY` | backend | Signs and verifies JWT tokens — keep secret |
| `JWT_ALGORITHM` | backend | Algorithm used for JWT signing (`HS256`) |
| `CORS_ORIGINS` | backend | Comma-separated allowed frontend origins |
| `VITE_API_URL` | frontend | URL the browser uses to reach the backend |
| `WORKER_CONCURRENCY` | worker | Number of concurrent background tasks |
| `ENVIRONMENT` | backend, worker | `development` / `staging` / `production` |

> Variables prefixed `VITE_` are embedded into the compiled JavaScript bundle at build time.
> Do **not** put secrets in `VITE_` variables — they are visible to every browser.

---

## Container Responsibilities

| Container | Image | Responsibilities |
|---|---|---|
| `frontend` | node:22-alpine | Serves the React SPA; Vite HMR in development; nginx static bundle in production |
| `backend` | python:3.12-slim | REST API, JWT auth, business logic, database access |
| `db` | postgres:16-alpine | Persistent relational storage; runs init SQL on first start |
| `worker` | python:3.12-slim | Exam variant generation, answer key generation, CSV import, analytics jobs |

---

## Why Four Containers?

**Single responsibility.** Each container does exactly one job. If the worker crashes
while processing a large CSV, the API stays up and students can still log in.

**Independent scaling.** In production, you can run 3 backend replicas and 1 worker
replica without duplicating the database. With everything in one container that is
impossible.

**Independent deploys.** You can deploy a new worker binary without touching the API
container, eliminating downtime for unrelated services.

**Security isolation.** The database container is not published to the internet;
only the backend and worker can reach it via the private Docker network.

---

## Future Scaling

The current architecture maps directly to a production Kubernetes deployment:

| Docker concept | Kubernetes equivalent |
|---|---|
| `docker-compose.yml` service | Deployment + Service |
| Named volume | PersistentVolumeClaim |
| Custom network | Namespace NetworkPolicy |
| Health check | `livenessProbe` / `readinessProbe` |
| `restart: unless-stopped` | `restartPolicy: Always` |

**Recommended growth path:**

1. **Add Redis** — one extra `redis:7-alpine` service; enables Celery task queue
   for the worker (replace the polling loop with real task routing).
2. **Add nginx reverse proxy** — terminates TLS, routes `/api/` to backend and
   everything else to the frontend static bundle.
3. **Extract analytics** — promote `_process_analytics` into its own Celery task;
   queue from a separate analytics worker replica.
4. **CI/CD** — GitHub Actions already has a workflow directory (`.github/`). Add a
   workflow that runs `docker compose build` and the test suite on every pull request.
