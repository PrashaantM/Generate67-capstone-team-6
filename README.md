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
Feature 1 establishes the unified security boundary, payload filtering mechanisms, and Role-Based Access Control (RBAC) layers for the Exam Generation and Analysis System. Because authentication and cryptographical identity signatures govern access across all functional components, this system enforces stateless session management using secure, encrypted tokens.

The application leverages standard **JSON Web Tokens (JWT)** to securely carry cryptographic identity claims (username, system-level roles, status indicators) without causing repeating relational database lookups during subsequent path invocations.

---

### 2. Functional & Subsystem Division
The engineering responsibilities for this core architecture were broken down into isolated, single-responsibility boundaries to prevent code collision:

* **User Data Store Subsystem:** Defines the structural layouts, password hashing fields, RBAC role string enumerations, account status active flags, and baseline initialization scripts (seed users). Plain-text passwords are never persisted; credentials are saved using adaptive cryptographic salting and hashing (`bcrypt`).
* **Cryptographic Token Subsystem:** Hosts the symmetric HMAC-SHA256 signature handlers, token configuration schemes, validation logic, expiration timestamps (`exp`), and structural payload decoders.
* **Inbound Interface Route Delivery:** Manages external authentication request streams at the `POST /api/auth/login` pipeline, handling request schema parsing, credential matching validation logic, and token payload output delivery.
* **Access Interception & Guard Dependencies:** Implements central security dependencies (e.g., `get_current_user`, `is_admin`) that intercept inbound requests, parse headers, validate active claims, and reject unauthorized actors with standard exception structures (`401 Unauthorized`, `403 Forbidden`).
* **Verification & Documentation Framework:** Composes automated integration test paths, overrides runtime dependencies safely via `app.dependency_overrides` for isolated evaluation sweeps, manages validation requirements mapping, and tracks technical specification logs.

---

### 3. Requirements Traceability Matrix (RTM)

This matrix maps each explicit functional requirement for Feature 1 directly to its internal backend code component and corresponding test routine to verify full implementation coverage.

| Requirement ID | Functional Requirement Summary | Backend Code Module Component | Verifying Test Routine (`tests/test_auth.py`) |
| :--- | :--- | :--- | :--- |
| **[F1-FR1]** | Instructors/admins secure login capability. | Inbound interface entry pipeline | `test_login_success()` |
| **[F1-FR2]** | Authenticate via stored user credentials. | DB session search queries + matching logic | `test_login_success()` |
| **[F1-FR3]** | Support Admin and Instructor accounts. | DB user schema role constraints | `test_admin_route_restriction_for_student()` |
| **[F1-FR4]** | Use JWT-based tokens for route requests. | Token construction engine utility modules | `test_login_success()` |
| **[F1-FR5]** | Backend API role protection enforcement. | `Depends()` role dependency functions | `test_admin_route_restriction_for_student()` |
| **[F1-FR6]** | Frontend interface page access rules. | Payload claim response object mapping fields | Verified by token decoding scopes |
| **[F1-FR7]** | Block unauthorized path invocations. | Gateway security boundary headers checkpoint | `test_protected_route_unauthenticated()` |
| **[F1-FR8]** | Direct payload actors to specific dashboard. | JSON payload metadata containing role data | Checked by client token response attributes |
| **[F1-FR9]** | Perform system account logouts securely. | Stateless client session token cleanup bounds | Validated via token lifecycle parameters |
| **[F1-FR10]** | Throw explicit exception strings for session timeout. | Internal verification checks handling expired tags | `test_protected_route_expired_token()` |
| **[F1-FR11]** | Zero plain-text credentials persistence. | Adaptive context mapping generation variables | Handled automatically by database ingestion |
| **[F1-FR12]** | Restrict validation checks on inactive accounts. | Account boolean status flags lookup checks | `test_login_inactive_user()` |
| **[F1-FR13]** | Data confinement to authorized users only. | Context metadata security parsing layers | `test_admin_route_restriction_for_student()` |
| **[F1-FR14]** | Support holistic verification testing frameworks. | Comprehensive modular mock suite setup scripts | Complete coverage verified by local test collection run |

---

## License

This project’s own source code is licensed under the [MIT License](LICENSE).

**Copyright holder:** Capstone Team 6 (UBCO COSC 499), year 2026. The MIT grant
is team-scoped for this course project (not separate personal copyrights per
member).

Third-party libraries keep their own upstream licenses. See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for a summary of the main
backend and frontend dependency license families. Confirm with the instructor
if a longer NOTICE appendix is required for final submission.
