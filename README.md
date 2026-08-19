# MCQ Exam Management Platform

> **Note:** This repository is forked from [UBCO-COSC499-S2026/capstone-team-6](https://github.com/UBCO-COSC499-S2026/capstone-team-6). The project was originally built for UBC Okanagan under that organization's GitHub account.

A web platform for instructors who build paper exams from question banks, generate randomized variants, export print-ready papers, upload OMR / scanner results, grade written answers by hand, and review exam analytics — without asking students to log in. Randomized variants help prevent cheating during in-person exams, and make it easier for instructors to identify it when it happens.

Built as a UBCO COSC 499 capstone (Team 6). Default development branch: [`dev`](https://github.com/UBCO-COSC499-S2026/capstone-team-6/tree/dev).

---

## 🔗 Live demo (GitHub Pages)

**[Open the demo →](https://prashaantm.github.io/Generate67-capstone-team-6/)**

GitHub Pages only serves static files — it can't run the FastAPI backend or the PostgreSQL database. So this build swaps the real API for an **in-browser mock**: the whole app runs, but every request is answered from sample data held in your own browser (`localStorage`), not a real server.

Sign in with any of the seeded demo accounts (also shown in the "Demo logins" banner on the page itself), password `demo1234` for all of them:

| Role | Email |
|------|-------|
| Admin | `admin@demo.local` |
| Instructor | `instructor@demo.local` |
| TA | `ta@demo.local` |

**What works:** logging in and switching roles, browsing/creating courses, offerings and question banks, writing questions of every type (MC/MA/TF/short answer/cloze), building an exam and attaching questions (manually or auto-generated), generating shuffled variants, PDF exports of a variant/answer key (built for real in the browser with jsPDF), grading written responses, roster management, a CSV results upload against the seeded roster, reports/analytics computed from whatever demo data exists, and the admin screens (accounts, audit log, retention). A "Reset demo data" button in the banner restores the original seed at any time.

**What doesn't work / is simplified:** nothing is shared between visitors or devices — it's your browser's local storage, and a private/incognito window or "Reset demo data" wipes it. DOCX exports fall back to a plain-text placeholder (only PDF is generated for real). Question bank/roster CSV import only understands simple CSVs with a `question_text`/`student_number` column, not the real DOCX/RTF/AIKEN/Blackboard/Respondus parsers. Backend business rules like similarity/plagiarism detection, exact randomization algorithms, and permission enforcement are approximated, not reproduced. Emails (activation, password reset) are never actually sent. And the logo images in the header/login screen 404 in this build — they're referenced by an absolute `/…` path in existing code that wasn't changed for the demo, so they resolve against the domain root instead of the `/Generate67-capstone-team-6/` subpath GitHub Pages serves this from.

How it's built: `frontend/src/demo/` (new files only) contains seed data and a fake backend that intercepts axios requests in-place of the real API client; `frontend/vite.config.gh-pages.js` + `frontend/index.gh-pages.html` build that variant with `base: /Generate67-capstone-team-6/`; `frontend/public/404.html` implements the standard [spa-github-pages](https://github.com/rafgraph/spa-github-pages) redirect trick so deep links and refreshes still work; `.github/workflows/deploy-pages.yml` builds and publishes it on every push to `dev`. One line of existing code *was* changed to make this possible: `src/App.jsx`'s `<BrowserRouter>` now takes `basename={import.meta.env.BASE_URL}`, which is a no-op (`"/"`) for local dev, Docker, and a real production deploy, and only does something on this GitHub Pages build — without it, react-router can't tell it's being served from a subpath and every in-app link breaks after the first page. The original line is left commented out just above it for reference.

### Switch to the real backend and database locally

The demo above never talks to a real server — everything is answered from mock data in your browser. To run the actual app against the real FastAPI backend and a real PostgreSQL database, follow **[Quick start](#quick-start)** below: `docker compose --profile dev up -d --build` brings up the real stack, seeded with real accounts (`admin@example.com` / `password123`, etc.), no mocking involved.

---

## What it does

| Area | What you get |
|------|----------------|
| **Accounts & roles** | Secure login for admins, instructors, and TAs. Password reset and account activation by email. |
| **Courses & offerings** | Courses with term/section offerings, co-instructors, and per-offering TA permissions (exams, results, analytics, grading). |
| **Question banks** | Create, import, export, tag, and share banks. Supports multiple choice, multiple answer, true/false, short answer, and fill-in-the-blank (cloze). |
| **Exam builder** | Attach questions by hand or auto-generate from pools (difficulty bands, mandatory questions, estimated marks). |
| **Variants & export** | Background worker generates randomized variants. Export PDF / DOCX papers and answer keys. |
| **Results** | Upload scanner CSV output, match students to variants, surface warnings for bad rows. |
| **Manual grading** | Grade short answer and cloze on a dedicated Analysis tab (Correct / Partial / Incorrect, per-blank marks, regrade history). |
| **Analytics & reports** | Item stats, score distributions, student reports, CSV/PDF export. Stats wait until written questions are fully graded. |

Students do **not** have accounts. The product is for instructors, TAs, and admins.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | React + Vite |
| Backend API | FastAPI (Python) |
| Database | PostgreSQL 16 |
| Background jobs | Custom worker (variant generation) |
| Local email | Mailpit (optional `dev` profile) |
| Packaging | Docker Compose |

---

## Repository layout

```
.
├── frontend/                 # React app (Vite)
├── backend/                  # FastAPI API + unit/integration tests
├── worker/                   # Variant generation worker
├── infrastructure/database/  # SQL init scripts + numbered migrations
├── docs/                     # Design, plans, logs, test data
├── scripts/                  # Local helper scripts
├── docker-compose.yml
├── .env.example
└── CONTRIBUTING.md
```

---

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine + Compose v2)
- Git
- A free port set: `5173` (UI), `8000` (API), `5432` (Postgres), optionally `8025` (Mailpit)

You do **not** need a local Node or Python install for day-to-day development — Compose runs those inside containers.

---

## Quick start

### 1. Clone and configure

```bash
git clone https://github.com/UBCO-COSC499-S2026/capstone-team-6.git
cd capstone-team-6
git checkout dev

cp .env.example .env
```

Open `.env` and replace every `PLACEHOLDER`:

| Variable | Notes |
|----------|--------|
| `POSTGRES_PASSWORD` | Pick a local password; use the **same** value inside `DATABASE_URL` |
| `DATABASE_URL` | `postgresql://mcq_user:<password>@db:5432/mcq_platform` |
| `JWT_SECRET_KEY` | e.g. `python3 -c "import secrets; print(secrets.token_hex(32))"` |
| `GOD_ADMIN_EMAIL` | Keep `admin@example.com` for local seed, or set your own admin email |
| `VITE_API_URL` | Leave `http://localhost:8000` for local work |
| `CORS_ORIGINS` | Leave `http://localhost:5173` for local work |

Never commit `.env`. It is git-ignored on purpose.

### 2. Start the stack

Recommended for local work (includes Mailpit for invite / password-reset emails):

```bash
docker compose --profile dev up -d --build
```

Without Mailpit:

```bash
docker compose up -d --build
```

Wait until the backend is healthy, then open:

| Service | URL |
|---------|-----|
| App | http://localhost:5173 |
| API | http://localhost:8000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Mailpit (dev profile) | http://127.0.0.1:8025 |

Check status anytime:

```bash
docker compose ps
docker compose logs -f backend
```

### 3. Sign in with seed accounts

Seeded on first database init (`infrastructure/database/init/02_seed.sql`):

| Email | Password | Role |
|-------|----------|------|
| `admin@example.com` | `password123` | Admin (default god admin when `GOD_ADMIN_EMAIL` matches) |
| `instructor@example.com` | `password123` | Instructor |
| `instructor2@example.com` | `password123` | Second instructor (collaboration demos) |
| `ta@example.com` | `password123` | Teaching assistant |
| `deactivated@example.com` | `password123` | Inactive — login must fail |

These passwords are for **local development only**. Change them (and rotate secrets) before any real deployment.

---

## Typical instructor workflow

1. Log in as an instructor.
2. Create or open a **course**, then pick a **course offering** (term / section). Nothing auto-selects an offering — choose deliberately.
3. Build or import a **question bank**; add MC / MA / TF / short answer / cloze questions.
4. Create an **exam**, attach questions manually or use **auto-generation** from linked pools.
5. Finalize the exam and **generate variants** (worker runs in the background).
6. **Export** PDF/DOCX for printing; use the answer key views for marking.
7. After the sitting, **upload results** (scanner CSV). Written-question columns are ignored with a warning and left for manual grading.
8. Open **Analysis** → **Manual Grading** for short answer / cloze; finish grading so item statistics unlock.
9. Review analytics and export student / exam reports as needed.

TA access is controlled per offering (view exams, results, analytics, and grading). Turning on grading in the UI also suggests Results and Analytics so the queue is reachable; the API still checks `can_grade` on every write.

---

## Development

### Hot reload

Compose bind-mounts `frontend/`, `backend/`, and `worker/`. Edit on the host; Vite and uvicorn reload inside the containers.

### Email locally

With `--profile dev`, Mailpit catches SMTP. Set in `.env` (see comments in `.env.example`):

```bash
EMAIL_BACKEND=smtp
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USE_TLS=false
```

Then restart the backend and open http://127.0.0.1:8025.  
More detail: [`docs/design/auth-email-local-testing.md`](docs/design/auth-email-local-testing.md).

### Database & migrations

- Fresh volumes run SQL under `infrastructure/database/init/` once on first Postgres start.
- Later schema changes live in `infrastructure/database/migrations/` and are applied by the backend on startup (tracked by **full filename**).
- Do not rename a migration that has already been applied to a shared database.

### Useful Compose commands

```bash
# Rebuild after Dockerfile or dependency changes
docker compose --profile dev up -d --build

# Stop (keeps the Postgres volume)
docker compose --profile dev down

# Reset the database volume (destroys local data)
docker compose --profile dev down -v
```

---

## Tests

Run tests **inside** the containers so they match CI.

### Backend

```bash
docker compose exec backend pytest -q --strict-markers
```

Focused examples:

```bash
docker compose exec backend pytest -q tests/integration/test_manual_grading_integration.py
docker compose exec backend pytest -q tests/test_auth.py
```

The backend suite rebuilds schema against a test database. Point it at throwaway data only (the Compose test path already does this).

### Frontend

```bash
docker compose exec frontend npx vitest run
```

### CI

Pull requests run Backend and Frontend workflows under GitHub Actions. Prefer green CI before merge.

---

## Roles at a glance

| Role | Typical access |
|------|----------------|
| **God admin** | Email matching `GOD_ADMIN_EMAIL`. Can invite other admins. |
| **Admin** | Manage instructor accounts. |
| **Instructor** | Courses, banks, exams, variants, results, analytics, grading, reports. |
| **TA** | Offering-scoped permissions set by an instructor. |

See also [`docs/ta-permission-matrix.md`](docs/ta-permission-matrix.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md) for sensitive auth / migration review rules.

---

## Documentation

| Doc | Purpose |
|-----|---------|
| [`docs/design/`](docs/design/) | Design notes and UI walkthrough screenshots |
| [`docs/plan/`](docs/plan/) | Project planning |
| [`docs/final/`](docs/final/) | Final deliverables / CI notes |
| [`docs/weekly logs/`](docs/weekly%20logs/) | Team weekly logs |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Review expectations for auth and migrations |
| [`.env.example`](.env.example) | Every environment variable explained inline |

---

## Contributing

1. Branch from `dev` (feature / fix branch).
2. Keep PRs focused; include tests for behavior you change.
3. Open a PR into `dev`. Ask for review before merge.
4. PRs that touch authentication, RBAC, or SQL migrations need an explicit second human reviewer — see [`CONTRIBUTING.md`](CONTRIBUTING.md).

Commit messages in this repo tend to be short and purposeful (`add: …`, `fix: …`, `implement: …`). Match that style when you can.

---

## Troubleshooting

| Symptom | Things to try |
|---------|----------------|
| Frontend can't reach API | Confirm `VITE_API_URL=http://localhost:8000` and that `mcq_backend` is healthy |
| Login fails for seed users | Volume may be empty or from another project — `docker compose down -v` then `up --build` (wipes DB) |
| Backend won't start outside development | `GOD_ADMIN_EMAIL` is required when `ENVIRONMENT` is not `development` |
| No invite / reset emails | Use `--profile dev`, point SMTP at Mailpit, open http://127.0.0.1:8025 |
| Stale schema after pulling | Restart backend so migrations apply; if init scripts changed and you need a clean slate, recreate the volume |
| Port already in use | Stop the other process on `5173` / `8000` / `5432`, or change the published ports in Compose |

---

## License

This project is released under the [MIT License](LICENSE).

---

## Team

UBCO COSC 499 — Capstone Team 6 (Summer 2026).

Questions about local setup: start with `.env.example`, then `docs/design/auth-email-local-testing.md`. For product behavior and deeper design, see `docs/design/`.
