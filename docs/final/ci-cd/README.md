# CI/CD Test and Coverage Logs

This folder documents where the GitHub Actions CI workflow writes generated test and coverage evidence.

The workflow in `.github/workflows/ci.yml` runs on pull requests and pushes to `dev` or `main` when backend, frontend, or workflow files change.

## Backend CI evidence

Generated during each CI run:

- `docs/final/ci-cd/backend-pytest.log`
- `docs/final/ci-cd/backend-coverage.json`
- `docs/final/ci-cd/backend-ci-summary.md`

Backend checks include:

- Python dependency installation
- Full backend pytest suite
- Backend coverage using `pytest-cov`
- GitHub Actions job summary
- Uploaded CI artifact named `backend-ci-logs`

## Frontend CI evidence

Generated during each CI run:

- `docs/final/ci-cd/frontend-vitest.log`
- `docs/final/ci-cd/frontend-build.log`
- `docs/final/ci-cd/frontend-coverage-summary.json`
- `docs/final/ci-cd/frontend-ci-summary.md`

Frontend checks include:

- Node dependency installation with `npm ci`
- Full Vitest test suite
- Frontend coverage using Vitest V8 coverage
- Production frontend build
- GitHub Actions job summary
- Uploaded CI artifact named `frontend-ci-logs`

## Notes

The generated report files are created inside the CI runner and uploaded as artifacts. They are not committed back to the repository on every run. The committed file in this folder is this README, which explains the report locations and how to find the CI evidence.
