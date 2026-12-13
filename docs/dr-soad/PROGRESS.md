# Progress log

Resume point for autonomous work (owner asleep from 2026-12-13). Update after every step.

**Order:** P0 → P0.5 (cleanup) → P-SEC (security, rate limits, fewer requests) → P1 → P2 → P3 → P4 → P5 → P6 → P7 (P8 is "later").

**Hard limits:** never push to `upstream` (push URL is disabled on purpose), never touch the Talent
repo/branches/database; tests use only the separate `drsoad-postgres` container
(`drsoad_test` DB). No deploys, no real WhatsApp/email, no paid services, no real student data,
no secrets in git. Decisions → `DECISIONS.md`, owner questions → `QUESTIONS.md`.

**How to run checks locally**
- Backend: `scripts/test-backend-docker.sh -q tests/…` (run in 2–3 batches of files, ~4 min each), which is `docker run --rm --network drsoad-net -v <repo>/backend:/app -w /app -e TEST_DATABASE_URL=postgresql+psycopg://drsoad:drsoad@drsoad-postgres:5432/drsoad_test drsoad-backend-test python -m pytest -q`
  (image `drsoad-backend-test` = this repo's backend Dockerfile + pytest/ruff/pip-audit; Postgres
  container `drsoad-postgres` on network `drsoad-net`, host port 5433).
- Frontend: `cd frontend && npm run lint && npm run build`; unit tests `npm run test:unit`.

## Status

| Phase | State | Commit |
|---|---|---|
| Setup | done — repo from LMS1 `perf/exam-autosave`, docs added | `Add Dr. Soad platform spec…` |
| P0 Branding / theme / landing | done — pytest 241 passed, lint + 7 unit tests + build green | `2a88c99` |
| P0.5 Cleanup | done — pytest 240 passed (3 batches), lint + 7 unit + build green | `P0.5: …` |
| P-SEC | next (audit + plan in `SECURITY.md`) | |
| P1–P7 | queued | |

## P0 checklist
- [x] backend: `core/themes.py`, `core/thresholds.py`, migration `0008`, `PUT /admin/settings/appearance` (primary admin), branding fields, Talent strings out, `DS-` codes, tests `test_appearance.py`
- [x] frontend: tokens in `globals.css`, `lib/themes.ts`, `lib/thresholds.ts`
- [x] frontend: fonts, BrandingEffect + no-flash script, brand mark/Brand, icon, proxy matcher, Appearance page + hook + types, landing page, Talent strings + hide student type, settings tab cleanup, unit test
- [x] docs: README, DESIGN.md / ARCHITECTURE.md override notes
- [x] pytest, lint, build green → commit `P0: …` → push
- [x] owner change: Desmos dropped (DECISIONS C1)

## Notes for resuming
- Memory is tight on this PC (12 GB, Chrome heavy): never run pytest (Docker) and `next build` at the same time.
  Run pytest in two batches (each under 10 min) if needed.
- Docker Desktop may need starting: `Start-Process "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe"`, then `docker start drsoad-postgres`.

## P0.5 checklist
- [x] inventory table in DECISIONS.md ("P0.5 — Cleanup inventory")
- [x] slice A: passages, answer-sheet mode, automatic points, calendar, /design (migrations 0009, 0010)
- [x] slice B: student type, course subject/level → track/stage (migrations 0011, 0012)
- [x] full pytest, lint, unit, build → commit `P0.5: …` → push

## Blockers
- none
