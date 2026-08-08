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

The generated report files are created inside the CI runner and uploaded as artifacts. They are not committed back to the repository on every run. The committed files in this folder are this README plus the two coverage baselines described below.

## Coverage regression baselines

`scripts/check-coverage-delta.py` compares each CI run's coverage against a committed baseline and fails the build if coverage drops by more than its `--tolerance` (default 0.5 percentage points):

- `docs/final/ci-cd/backend-coverage-baseline.json`
- `docs/final/ci-cd/frontend-coverage-baseline.json`

These are the one exception to "`*.json` in this folder is generated evidence, don't commit it" — the `.gitignore` here explicitly un-ignores just these two filenames. Without a committed baseline, the check has nothing to compare against and skips itself (prints "No baseline found... skipping regression check", exits 0) — which is a silent no-op, not an enforced gate.

To refresh a baseline (e.g. after a deliberate, reviewed coverage change), run the same commands CI runs and pass `--update-baseline`:

```bash
# Backend
cd backend && python -m pytest -q --strict-markers --cov=app \
  --cov-report=json:../docs/final/ci-cd/backend-coverage.json
python ../scripts/check-coverage-delta.py \
  ../docs/final/ci-cd/backend-coverage.json \
  ../docs/final/ci-cd/backend-coverage-baseline.json \
  --update-baseline

# Frontend
cd frontend && npx vitest run --coverage --coverage.provider=v8 \
  --coverage.reporter=json-summary --coverage.reportsDirectory=coverage
cp coverage/coverage-summary.json ../docs/final/ci-cd/frontend-coverage-summary.json
python3 ../scripts/check-coverage-delta.py \
  ../docs/final/ci-cd/frontend-coverage-summary.json \
  ../docs/final/ci-cd/frontend-coverage-baseline.json \
  --update-baseline
```

Then commit the updated baseline file(s) as part of the same PR that changed coverage, so the diff is reviewable.
