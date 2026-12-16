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
| P0.5 Cleanup | done — pytest 240 passed (3 batches), lint + 7 unit + build green | `9bfa39f` |
| P-SEC | in progress (audit + plan + baseline numbers in `SECURITY.md`) | |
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

## P-SEC checklist (commit per part: `P-SEC (n/5): …`)
- [x] audit + plan (`SECURITY.md` §1–2), baseline bench numbers (`scripts/bench-backend-docker.sh`, SECURITY.md)
- [x] 1/5 rate limits (pluggable store + eviction, per-user/IP on every route, 429 + Retry-After, trusted client IP), auth hardening (constant-time login, change-password limit, refresh limit, sid revocation, logout CSRF + Origin check, no lifetime upgrade), API security headers, auth audit events
- [x] 2/5 authz fixes (public logo, granted attempts, lesson video URL provider + signing, file purpose/academy checks, bulk academy checks, assistants: admins list + audit log primary-only, URL scheme validation) + IDOR test suite over every route
- [x] 3/5 uploads (stream cap, Pillow decode + re-encode, PDF check) + Excel (formula escaping everywhere, import size/row limits, corrupt file 422, commit row cap) + builder/upload/export audit
- [ ] 4/5 fewer requests (N+1: /me/dashboard, /admin/groups, attendance, admin dashboard; branding Cache-Control/ETag; pagination; indexes; TanStack defaults, polling only on live pages + paused when hidden; Next CSP/HSTS headers)
- [ ] 5/5 pip-audit + npm audit, SECURITY.md final, after numbers, full checks → push

## Blockers
- none

## Resume note (P-SEC)
- 1/5 DONE (commit `P-SEC (1/5)`): backend 252 passed (run in 6 small batches after the first full run was
  stopped for low memory; the rerun also caught a MemoryStore first-sweep bug, fixed), frontend unit 12/12, lint clean,
  build OK.
- 2/5 DONE (commit `P-SEC (2/5)`): A1, A3, B4 (video service, recording redirects, watermark, inline/attachment,
  published check), B5, B7, B10, IDOR sweep. Backend 267 passed (small batches), unit 14/14, lint clean, build OK.
- 3/5 DONE (commit `P-SEC (3/5)`): body-size limits, capped reads, image re-encode, PDF check, Excel escaping on
  every export, import limits, catch-all admin audit. Backend 275 passed (small batches); no frontend changes.
- 4/5 next: fewer requests — N+1 fixes (/me/dashboard 23 queries, /admin/groups 16, attendance 14, admin dashboard 18),
  branding Cache-Control/ETag, pagination/indexes, TanStack defaults (no 4xx retry, no refetch on focus for heavy
  pages, polling only on live pages, paused when hidden), Next CSP/HSTS headers (read Next 16 CSP docs first).
