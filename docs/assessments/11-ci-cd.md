# Assessment 11: CI/CD

**Status:** Partial

## What Was Asked
Configure GitHub Actions for linting, type checks, unit/integration tests, security/dependency scans, Docker builds, registry publishing, staging deploy, approval-gated production release, and rollback.

## What I Built
* [ci.yml](../../.github/workflows/ci.yml) running on push/PR to `main` with 3 jobs:
  * `api`: Node 22 + `postgres:16-alpine` test service (distinct from Neon PostgreSQL 18.7), runs `typecheck`, `build`, `db:migrate`, and `test`.
  * `web`: Node 22 runs `typecheck`, `test` (Vitest), and `build`.
  * `analytics`: Python 3.12 runs `pip install -r requirements.txt` and `pytest`.

## How to Verify
* Inspect [ci.yml](../../.github/workflows/ci.yml) and check the repository's GitHub Actions tab.

## Test & CI Evidence
* **WorkSphere CI #4** on `ab5156c` (PR #1) passed on GitHub Actions.
* **Not verified yet:** GitHub Actions status for commits after `ab5156c` (PR #2 `6212446`, PR #3 `2e43e9c`, PR #4 `37e7f43`) has not yet been confirmed on the GitHub Actions tab.

## Honest Status & Known Gaps
* **Partial:** Playwright E2E in CI, security/dependency scans, Docker image builds, staging/production approval gates, and automated rollback are not implemented.
