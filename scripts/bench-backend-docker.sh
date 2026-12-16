#!/usr/bin/env bash
# Endpoint benchmark (p50/p95 + SQL per request) in Docker against the separate drsoad_bench DB.
# The bench DB is wiped on every run. Usage: scripts/bench-backend-docker.sh [output.json]
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$(pwd -W 2>/dev/null || pwd)"
docker exec drsoad-postgres psql -U drsoad -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='drsoad_bench'" | grep -q 1 \
  || docker exec drsoad-postgres createdb -U drsoad drsoad_bench
MSYS_NO_PATHCONV=1 docker run --rm --network drsoad-net \
  -v "${repo}/backend:/app" -w /app \
  -e BENCH_DATABASE_URL=postgresql+psycopg://drsoad:drsoad@drsoad-postgres:5432/drsoad_bench \
  -e BENCH_JSON="${1:+/app/bench/$(basename "$1")}" \
  -e PYTHONDONTWRITEBYTECODE=1 \
  -e BENCH_SQL_TRACE="${BENCH_SQL_TRACE:-}" -e BENCH_REQUESTS="${BENCH_REQUESTS:-60}" \
  drsoad-backend-test python -m bench.bench_endpoints
