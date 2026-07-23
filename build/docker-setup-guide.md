# Docker Setup Guide

> Goal: Get the MCQ Exam Management Platform running locally in under 10 minutes.

---

# Our Docker Set Up

Docker packages our application and everything it needs to run into isolated environments. We will have 4 **containers**.


With this we will prevent:

- "Works on my machine" issues
- Version conflicts
- Missing dependencies
- Different operating system behavior

---

# Project Architecture

| Container | Purpose |
|------------|------------|
| frontend | React application (user interface) |
| backend | FastAPI REST API and business logic |
| worker | Background processing jobs |
| db | PostgreSQL database |
| mailpit | Optional local SMTP catcher (compose `--profile dev`; UI on 127.0.0.1:8025) |

### How they communicate

```text
Instructor/Admin
        │
        ▼
React Frontend
        │
        ▼
FastAPI Backend
        │
   Verify User
        │
        ▼
PostgreSQL
        │
Password Hash Match
        │
        ▼
Issue JWT
        │
        ▼
Authenticated Requests
```

The frontend talks to the backend.

The backend talks to the database.

The worker performs background tasks and also talks to the database.

The browser never accesses the database directly.

---

# Prerequisites

Install:

- Docker Desktop
- Git


> Windows users should enable WSL2 integration in Docker Desktop.

---

# Initial Setup

## 1. Clone the repository

```bash
git clone https://github.com/UBCO-COSC499-S2026/capstone-team-6.git
cd capstone-team-6
```

---

## 2. Switch to your working branch

```bash
# Check out an existing branch
git checkout branch-name

# Or create a new branch from dev
git checkout -b your-branch-name
```

---

## 3. Create your environment file

```bash
cp .env.example .env
```

Open `.env` and replace all `placeholder` values.

### Required values

| Variable | Example |
|-----------|-----------|
| POSTGRES_PASSWORD | `<your-strong-password>` |
| DATABASE_URL | Update password to match POSTGRES_PASSWORD |
| JWT_SECRET_KEY | Generate a random secret |

Generate a JWT secret:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Leave:

```env
ENVIRONMENT=development
```

unchanged.

---

## 4. Build and start the application

```bash
docker compose up --build
```

First startup may take several minutes because Docker needs to download images and install dependencies.

---

## 5. Verify everything works

Open:

| Service | URL |
|----------|----------|
| Frontend | http://localhost:5173 |
| API Docs | http://localhost:8000/api/v1/docs |
| Health Check | http://localhost:8000/health |
| Mailpit (local auth emails) | http://localhost:8025 |

Seed login: `admin@example.com` / `password123`.  
For god-admin invites, activation, and Mailpit testing see [`docs/design/auth-email-local-testing.md`](../docs/design/auth-email-local-testing.md).

---






# First Run Checklist

- [ ] Frontend loads successfully
- [ ] API documentation loads
- [ ] Health endpoint returns a successful response
- [ ] All containers show as running

Check container status:

```bash
docker compose ps
```

---






# Daily Development Workflow

## Start everything

```bash
docker compose up
```

Run in background:

```bash
docker compose up -d
```

---

## Stop everything

```bash
docker compose down
```

---

## View logs

All services:

```bash
docker compose logs -f
```

Backend only:

```bash
docker compose logs -f backend
```

---

## Open a shell inside the backend

```bash
docker compose exec backend bash
```

---

## Run tests

```bash
docker compose exec backend pytest tests/ -v
```

---

# Making Code Changes

## Backend

The backend automatically reloads when Python files change.

No restart is normally required.

---

## Worker

Restart after making code changes:

```bash
docker compose restart worker
```

---

## Frontend

Vite automatically refreshes the browser when files change.

No restart required.

---

# Resetting the Database

Delete all database data:

```bash
docker compose down -v
```

Then start again:

```bash
docker compose up
```

> Warning: This permanently deletes local database data.

---

# Applying a New `init/*.sql` File Without Wiping the Database

Every file in `infrastructure/database/init/` (e.g. `14_offering_question_bank.sql`) is
run by the official Postgres image's docker-entrypoint only the first time it
initializes a **fresh, empty** data volume. On an existing `db` volume — any
environment you've already run `docker compose up` against, including a
teammate's local setup or a deployed environment — new init scripts merged
into `dev` are silently skipped, because Postgres never re-runs
`docker-entrypoint-initdb.d` against a volume that already has data.

Do **not** run `docker compose down -v` on a shared or already-provisioned
database just to pick up a new init script — that deletes all existing rows
(exams, question banks, results, users, etc).

Instead, apply the new file in place, once, against the running container:

```bash
docker compose exec -T db psql -U mcq_user -d mcq_platform \
  < infrastructure/database/init/14_offering_question_bank.sql
```

`$POSTGRES_USER`/`$POSTGRES_DB` live in `.env` for Docker Compose's own
substitution — they are not exported into your host shell, so referencing
them this way would run `psql -U "" -d ""`. Use the concrete credentials
from `.env` (`mcq_user` / `mcq_platform`) as shown above.

This is safe to re-run: every init script uses `CREATE TABLE IF NOT EXISTS`
(and similarly idempotent guards), so applying it against a database that
already has the table is a no-op. Only skip this step if the volume is being
created for the first time (a fresh `docker compose up` already runs every
`init/*.sql` file, including new ones, automatically).

---

# Testing & Verification

## Check all containers are healthy

```bash
docker compose ps
```

All four services (`db`, `backend`, `frontend`, `worker`) should show **healthy** or **Up**.

---

## Test the backend

```bash
# Liveness probe
curl http://localhost:8000/health
# Expected: {"status":"healthy","service":"backend"}

# Readiness / status endpoint
curl http://localhost:8000/api/v1/status
# Expected: {"status":"operational","version":"1.0.0","environment":"development",...}
```

Open **http://localhost:8000/api/v1/docs** in a browser to verify Swagger UI loads.

---

## Test the frontend

Open **http://localhost:5173** in a browser.

- The page title should read "MCQ Exam Management Platform"
- A JSON block showing the backend status should be visible on the page
- The "Open API Docs" link should navigate to Swagger UI

---

## Verify the database schema and seed data

```bash
# List all tables
docker exec mcq_db psql -U mcq_user -d mcq_platform -c "\dt"
# Expected: 6 tables — users, question_banks, questions, exams, exam_variants, exam_results

# Check seed users
docker exec mcq_db psql -U mcq_user -d mcq_platform -c "SELECT email, role FROM users;"
# Expected:
#  admin@example.com      | administrator
#  instructor@example.com | instructor

# Verify extensions are enabled
docker exec mcq_db psql -U mcq_user -d mcq_platform -c "\dx"
# Expected: uuid-ossp and pgcrypto listed
```

If the seed data is missing, the postgres volume may have been initialized before the SQL scripts were present. Run:

```bash
docker compose down -v
docker compose up --build
```

---

## Verify the worker started correctly

```bash
docker compose logs worker | head -20
# Expected: lines containing "DB connectivity check passed" and "Worker loop started"
```

---

## Run the backend test suite

```bash
docker compose exec backend pytest tests/ -v
```

> Tests directory is empty until unit tests are added in a later PR.

---

# Common Troubleshooting

## Port already in use

Another program is using one of the required ports.

Check:

```bash
lsof -i :8000
lsof -i :5432
lsof -i :5173
```

Stop the conflicting process or change the port mapping.

---

## Database authentication failed

Ensure:

- POSTGRES_PASSWORD
- DATABASE_URL

use the same password.

Then reset the database:

```bash
docker compose down -v
docker compose up --build
```

---

## Frontend cannot reach the API

Verify:

```env
VITE_API_URL=http://localhost:8000
```

Check container health:

```bash
docker compose ps
```

---

## Container exits immediately

View logs:

```bash
docker compose logs <service-name>
```

Common causes:

- Missing environment variables
- Python import errors
- Database startup failures

---






# Useful Commands

```bash
# Start containers
docker compose up

# Start in background
docker compose up -d

# Rebuild images
docker compose up --build

# Stop containers
docker compose down

# View logs
docker compose logs -f

# Check status
docker compose ps

# Open backend shell
docker compose exec backend bash

# Run tests
docker compose exec backend pytest tests/ -v

# Reset database
docker compose down -v
```

---
