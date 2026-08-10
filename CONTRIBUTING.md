# Contributing

## Sensitive areas

Two categories of change carry higher risk than the rest of the codebase and require an explicit human reviewer sign-off in the PR before merge, even when the diff looks small or was AI-assisted:

1. **Authentication / RBAC** — password hashing, JWT signing/verification, and role/permission checks (`backend/app/auth_utils.py`, `backend/app/jwt_utils.py`, `backend/app/security/`, and any `Depends()` role-check function). A subtle change here (e.g. an inverted role check, a weakened token expiry check) can silently grant access it shouldn't.
2. **Database migrations** — anything under `infrastructure/database/migrations/`. Migrations are difficult or impossible to cleanly reverse once applied to a real database; a bad migration can corrupt or lose data.

For PRs touching either area:

- Tag a second reviewer who reads the diff line-by-line (not just skims the description).
- The reviewer should confirm the change was tested against realistic data/scenarios, not just unit-mocked paths.
- Note in the PR description what was manually verified.

This applies regardless of whether the change was written by hand or with AI assistance — see the "AI assistance" section of the [PR template](.github/pull_request_template.md).
