# Dr. Soad Hassan Platform

A single-teacher learning platform for **Dr. Soad Hassan**, who teaches **EST and SAT Math** fully online:
live sessions, recorded lessons, quizzes and mock exams with per-lesson analytics, points per group, and a
parent view. All UI text is Egyptian Arabic (RTL); math and lesson names stay LTR.

This codebase started as a copy of the Talent Academy LMS. The product spec is
[`docs/dr-soad/SPEC.md`](docs/dr-soad/SPEC.md), and it wins over everything else; its §16 (Phase R, brief
[`docs/dr-soad/PHASE-R.md`](docs/dr-soad/PHASE-R.md)) wins over its earlier sections. Screen designs are in
`docs/dr-soad/design/v2/` (students, groups, lessons, exams, parent portal) and `docs/dr-soad/design/` (the
other screens); `docs/dr-soad/design/old/` keeps the files v2 replaced, for reference only.

## Where things are

| | |
|---|---|
| Spec, designs, reference screenshots | `docs/dr-soad/` |
| Build progress (what's done / next / blockers) | `docs/dr-soad/PROGRESS.md` |
| Decisions taken without the owner (what, why, how to undo) | `docs/dr-soad/DECISIONS.md` |
| Open questions for the owner | `docs/dr-soad/QUESTIONS.md` |
| Architecture (inherited, with Dr. Soad changes at the top) | `docs/ARCHITECTURE.md` |
| Design system (inherited, with Dr. Soad changes at the top) | `docs/DESIGN.md` |
| Deployment notes | `docs/DEPLOYMENT.md` |

## Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, TanStack Query v5.
- **Backend:** FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, PostgreSQL 16, APScheduler.
- **Storage:** S3-compatible (Cloudflare R2 in production, MinIO locally).

## Local development

```bash
docker compose -f docker-compose.dev.yml up
```

Starts PostgreSQL (`drsoad` database), MinIO (`drsoad-files`, `drsoad-backups`), the backend and the frontend.
Seed a dev admin and sample students with `python -m app.cli.seed_dev` in the backend container
(admin `admin@drsoad.dev`, students `DS-000001…`; dev data only).

- Frontend: <http://localhost:3000>
- API docs: <http://localhost:8000/docs>

## Checks

```bash
# backend (needs a Postgres; TEST_DATABASE_URL must point at a *_test database)
cd backend && python -m pytest -q
# or in Docker, against the dev Postgres's drsoad_test database (see the script's header)
bash scripts/test-backend-docker.sh -q

# frontend
cd frontend && npm run lint && npm run test:unit && npm run build

# browser tests (every screen at 1280 / 390 in light and dark, and the exam runner): frontend/e2e/README.md
cd frontend && npm run test:e2e
```

## Rules this platform keeps

- Nothing is sent to WhatsApp automatically: only `wa.me` buttons with a ready message.
- Points are per group: earned automatically (live attendance, the first full watch of a lesson, the first
  attempt of a quiz or mock) and still editable by the admin; every change is an event in `point_events`
  (SPEC §4, §16 D10).
- Access comes only from the student's group, whose track and stage decide everything (SPEC §16 D1–D3).
  Screens name the stage («EST · بيزكس»), never a course.
- Parents log in on their own page with the child's code + the guardian phone saved on that student; there is
  no parent password (SPEC §16 D11–D12).
- Attendance is automatic from joining the live session on the platform (late after 15 minutes).
- Analytics colours are fixed in every theme: green ≥ 80 %, amber 50–79 %, red < 50 %.
