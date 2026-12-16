#!/usr/bin/env bash
# Run the backend tests in Docker against the separate drsoad Postgres (never the Talent one).
#
# One-time setup (local dev only):
#   docker network create drsoad-net
#   docker run -d --name drsoad-postgres --network drsoad-net -p 5433:5432 \
#     -e POSTGRES_USER=drsoad -e POSTGRES_PASSWORD=drsoad -e POSTGRES_DB=drsoad \
#     -v drsoad_pg_data:/var/lib/postgresql/data postgres:16-alpine
#   docker exec drsoad-postgres createdb -U drsoad drsoad_test
#   docker build -t drsoad-backend backend
#   docker build -t drsoad-backend-test -f backend/Dockerfile.test backend   (adds pytest, ruff, mypy, pip-audit)
#
# Usage: scripts/test-backend-docker.sh -q tests/test_x.py   (any pytest args)
# Never run two of these at once: they share the drsoad_test database.
set -euo pipefail
cd "$(dirname "$0")/.."
# Docker Desktop on Windows needs a drive path (C:/...); pwd -W exists only in Git Bash.
repo="$(pwd -W 2>/dev/null || pwd)"
MSYS_NO_PATHCONV=1 docker run --rm --network drsoad-net \
  -v "${repo}/backend:/app" -w /app \
  -e TEST_DATABASE_URL=postgresql+psycopg://drsoad:drsoad@drsoad-postgres:5432/drsoad_test \
  -e PYTHONDONTWRITEBYTECODE=1 \
  drsoad-backend-test python -m pytest -p no:cacheprovider "$@"
