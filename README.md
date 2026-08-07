# Project-Starter

Please use the provided folder structure for your docs (project plan, design documenation, communications log, weekly logs and final documentation), source code, tesing, etc.    You are free to organize any additional internal folder structure as required by the project.  The team **MUST** use a branching workflow and once an item is ready, do remember to issue a PR, review and merge in into the master brach.
```
.
├── docs                    # Documentation files (alternatively `doc`)
│   ├── TOC.md              # Table of contents
|   ├── charter/charter.md  # Team Charter
│   ├── plan                # Project Scope and Project Charter
│   ├── design              # Getting started guide
│   ├── final               # Getting started guide
│   ├── logs                # Team Logs
│   └── ...
├── build                   # Compiled files (alternatively `dist`))
├── app                     # Source files (alternatively `lib` or `src`)
├── test/                     # Automated tests directory
│   ├── conftest.py           # Shared testing database fixtures
│   ├── unit/                 # Unit tests (Isolated computations)
│   │   └── test_utilities.py
│   └── integration/          # Integration tests (Speaks to postgres_db container)
│       └── test_database.py
├── tools                   # Tools and utilities
├── LICENSE                 # The license for this project
└── README.md
```
You can find additional information on folder structure convetions [here](https://github.com/kriasoft/Folder-Structure-Conventions).

Also, update your README.md file with the team and client/project information.  You can find details on writing GitHub Markdown [here](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) as well as a [handy cheatsheet](https://enterprise.github.com/downloads/en/markdown-cheatsheet.pdf).



## Feature 1 Architecture: Shared Login, Authentication, and Role-Based Access Control (RBAC)

### 1. Architectural Summary
Feature 1 implements login, authentication, and Role-Based Access Control (RBAC) for the Exam Generation and Analysis System. Since every part of the app needs to check who's logged in and what they're allowed to do, the system uses stateless sessions backed by signed tokens instead of server-side session storage.

The application uses standard **JSON Web Tokens (JWT)**: a signed token carries the user's identity (username, role, active status), so the API can verify a request without a database lookup on every call.

---

### 2. Functional & Subsystem Division
The engineering responsibilities for this core architecture were broken down into isolated, single-responsibility boundaries to prevent code collision:

* **User data store:** Defines the `user` table, password hash column, role enum (`admin`/`instructor`), active-status flag, and seed data for initial accounts. Plain-text passwords are never stored; credentials are hashed with `bcrypt` before being saved.
* **JWT tokens:** Issues and verifies JSON Web Tokens signed with HMAC-SHA256, including expiration (`exp`) handling and decoding the token payload back into a user identity.
* **Login endpoint:** Handles `POST /api/auth/login` — validates the request body, checks the submitted credentials against the stored password hash, and returns a signed JWT on success.
* **Auth dependencies:** FastAPI dependencies (e.g., `get_current_user`, `is_admin`) that every protected route can depend on. They read the `Authorization` header, validate the token, and return `401 Unauthorized` or `403 Forbidden` when a request isn't allowed through.
* **Tests:** Automated integration tests that exercise the routes above, using `app.dependency_overrides` to substitute test fixtures for real dependencies.

---

### 3. Requirements Traceability Matrix (RTM)

This matrix maps each explicit functional requirement for Feature 1 directly to its internal backend code component and corresponding test routine to verify full implementation coverage.

| Requirement ID | Functional Requirement Summary | Backend Code Module Component | Verifying Test Routine (`tests/test_auth.py`) |
| :--- | :--- | :--- | :--- |
| **[F1-FR1]** | Instructors/admins secure login capability. | Login endpoint (`POST /api/auth/login`) | `test_login_success()` |
| **[F1-FR2]** | Authenticate via stored user credentials. | DB lookup + `bcrypt` password comparison | `test_login_success()` |
| **[F1-FR3]** | Support Admin and Instructor accounts. | `user.role` column constraint | `test_admin_route_restriction_for_student()` |
| **[F1-FR4]** | Use JWT-based tokens for route requests. | JWT signing/verification utilities | `test_login_success()` |
| **[F1-FR5]** | Backend API role protection enforcement. | Role-checking `Depends()` functions | `test_admin_route_restriction_for_student()` |
| **[F1-FR6]** | Frontend interface page access rules. | Role claim included in the JWT payload | Verified by token decoding scopes |
| **[F1-FR7]** | Block unauthorized path invocations. | `get_current_user` auth dependency | `test_protected_route_unauthenticated()` |
| **[F1-FR8]** | Direct payload actors to specific dashboard. | Role field in the login response body | Checked by client token response attributes |
| **[F1-FR9]** | Perform system account logouts securely. | Client discards the JWT (stateless session) | Validated via token lifecycle parameters |
| **[F1-FR10]** | Throw explicit exception strings for session timeout. | Expired-token check in the auth dependency | `test_protected_route_expired_token()` |
| **[F1-FR11]** | Zero plain-text credentials persistence. | `bcrypt` password hashing on write | Handled automatically by database ingestion |
| **[F1-FR12]** | Restrict validation checks on inactive accounts. | `user.is_active` flag check at login | `test_login_inactive_user()` |
| **[F1-FR13]** | Data confinement to authorized users only. | Role/ownership checks in auth dependencies | `test_admin_route_restriction_for_student()` |
| **[F1-FR14]** | Support holistic verification testing frameworks. | Full `tests/test_auth.py` mock suite | Complete coverage verified by local test collection run |

---

## License

This project is distributed under the [MIT License](LICENSE).
