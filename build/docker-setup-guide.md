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

## 2. The development branch 'dev' is set to default. Switch to working branch.



---

## 3. Create your environment file

```bash
cp .env.example .env
```

Open `.env` and replace all `placeholder` values.

### Required values

| Variable | Example |
|-----------|-----------|
| POSTGRES_PASSWORD | myDevPassword123! |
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
