# Decisions taken without the owner

Each entry: what, why, how to undo. Newest phase at the bottom.

## Setup

| # | Decision | Why | How to undo |
|---|---|---|---|
| S1 | Repo started from LMS1 branch `perf/exam-autosave`, not `main` | Newest code: `main` + critical exam-flow fixes + autosave/query-count work, not yet merged to LMS1 `main` | Re-create from `upstream/main` |
| S2 | New migrations start at `0008` | `0007_exam_answer_client_seq_bigint` already existed in the starting code, so SPEC §0's "0007 onward" is shifted by one | n/a |
| S3 | `upstream` push URL set to `DISABLED-never-push-to-talent` | Owner's hard limit: never push to the Talent repo | `git remote set-url --push upstream <url>` |
| S4 | Tests run against a separate `drsoad-postgres` container (`drsoad_test`), not the Talent dev Postgres | Owner's hard limit: only drsoad databases | n/a |

## P0

| # | Decision | Why | How to undo |
|---|---|---|---|
| P0-1 | Dev/e2e/prod-example infra names `talent` → `drsoad` (DB user/name, R2 buckets, compose project/volumes, seed emails `admin@drsoad.dev`) | Keeps the two platforms' data apart; this is a new deployment. Both dev stacks use the same ports, so only one runs at a time | Rename back in `backend/app/core/config.py`, `docker-compose.*.yml`, `.env*.example`, `frontend/e2e/support.ts` |
| P0-2 | Generated student codes use `DS-000001` (was `TA-`) | Talent prefix is brand-specific; existing manual codes are untouched, the sequence is shared | `services/students.py: generate_student_code` |
| P0-3 | Student type (academy/external) only hidden in the UI in P0; access rule unchanged | SPEC §1 says hide it; changing who is subscription-gated is decided with the add-student form in P1 (see P1 entries) | n/a |
| P0-4 | `PUT /admin/settings` (general settings) is now primary-admin only, like Appearance; colours and logo moved out of it into `PUT /admin/settings/appearance` | SPEC §2/§12: assistants can't change Appearance/Settings; leaving colours in the general endpoint would bypass the theme gate | `api/v1/admin_settings.py` dependency back to `require_admin` |
| P0-5 | `primary_color`/`accent_color` are kept and follow the theme (custom colours are kept when switching to a preset) | SPEC §2 "Keep primary_color/accent_color working" (PDF/Excel still read them) | n/a |
| P0-6 | Admin shell keeps its layout in P0, only colours/logo change; the design's dark rail arrives with P1 | Rail links to pages that don't exist until P1–P3 | n/a |
| P0-7 | Theme names on the Appearance cards use the design file's wording (e.g. "برقوقي وروز · الافتراضي") rather than the SPEC table's shorter names | Rule: UI copy exactly as in the design files | `frontend/src/lib/themes.ts` |
| P0-8 | Dark mode surfaces = the Admin-Appearance dark preview (`#17121A` page, `#221B26` card, `#3A2E40` line, `#F4EDF5` text) | Only dark palette in the designs | `styles/globals.css` |

## Owner change of plan (2026-12-13)

| # | Decision | Why | How to undo |
|---|---|---|---|
| C1 | **Desmos dropped completely** (owner's instruction). Removed from SPEC §6.3, the P8 row and §15, and the Desmos button from `design/Exam.dc.html`. No `NEXT_PUBLIC_DESMOS_API_KEY`, no `desmos.com` in the CSP, no Desmos code (none had been written). `exams.calculator_allowed` is **not** added: nothing else would use it. The "is the calculator allowed" question to the teacher went with it. The landing copy "…بموديولين والآلة الحاسبة" in `Main.dc.html` is kept as written (it describes the real SAT format, not a platform feature). | Owner decision | Restore from git history (`docs/dr-soad/SPEC.md`, `design/Exam.dc.html`) |
