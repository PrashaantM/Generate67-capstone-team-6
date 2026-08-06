# Third-Party Notices

This repository’s own source is licensed under the MIT License
(see [LICENSE](LICENSE)). Copyright for that MIT grant is held by
**Capstone Team 6 (UBCO COSC 499)**, not by individual team members under
separate personal copyrights.

This file records the main third-party packages the application depends on
and their upstream license families, so attribution expectations are easy to
review. Exact license text for each package ships with that package’s own
distribution (PyPI / npm). Confirm with the course instructor (Scott) if a
longer NOTICE appendix is required for the final handoff.

## Backend (`backend/requirements.txt`)

| Package | Typical license |
| --- | --- |
| fastapi | MIT |
| uvicorn | BSD-3-Clause |
| python-jose | MIT |
| PyJWT | MIT |
| bcrypt | Apache-2.0 |
| passlib | BSD |
| asyncpg | Apache-2.0 |
| SQLAlchemy | MIT |
| alembic | MIT |
| psycopg2-binary | LGPL with exceptions |
| pydantic-settings | MIT |
| python-dotenv | BSD-3-Clause |
| email-validator | Unlicense |
| python-multipart | Apache-2.0 |
| httpx | BSD-3-Clause |
| reportlab | BSD |
| python-docx | MIT |
| pypdf | BSD-3-Clause |
| striprtf | BSD-3-Clause |
| pytest | MIT |
| pytest-asyncio | Apache-2.0 |
| pytest-cov | MIT |
| pytest-md-report | MIT |

## Frontend production (`frontend/package.json` dependencies)

| Package | Typical license |
| --- | --- |
| axios | MIT |
| html2canvas | MIT |
| jspdf | MIT |
| mammoth | BSD-2-Clause |
| papaparse | MIT |
| react | MIT |
| react-dom | MIT |
| react-router-dom | MIT |

## Frontend development (`frontend/package.json` devDependencies)

| Package | Typical license |
| --- | --- |
| @testing-library/dom | MIT |
| @testing-library/jest-dom | MIT |
| @testing-library/react | MIT |
| @testing-library/user-event | MIT |
| @vitejs/plugin-react | MIT |
| @vitest/browser | MIT |
| @vitest/coverage-v8 | MIT |
| happy-dom | MIT |
| vite | MIT |
| vitest | MIT |

## Notes

- This notice is informational for the course project and does not replace the
  upstream license files bundled with each dependency.
- Runtime containers may also include OS packages from the base images; those
  remain under their distribution licenses.
- If Scott requests a fuller attribution appendix for submission, expand this
  file from the package metadata above rather than changing the MIT grant in
  [LICENSE](LICENSE).
