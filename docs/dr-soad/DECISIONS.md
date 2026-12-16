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

## P0.5 — Cleanup inventory

Owner instruction (P0.5): remove every feature that is not in SPEC/designs completely, dropping tables/columns with
reversible migrations (this repo has only dev/test data). Where SPEC said "hide, keep the table" (passages,
student type, point_ledger), the later owner instruction wins. Downgrades recreate the dropped structures **empty**.

| Feature | Where | Removed / kept | Why |
|---|---|---|---|
| Reading passages | `exam_passages` table, `exam_questions.passage_id`, passage endpoints/schemas/service, admin "القطع" tab, passage panel in the exam runner, `passage` file purpose | **Removed** (table + column dropped) | Math exams have no passages; SPEC §6.2 already hid them |
| Paper answer-sheet mode | `exams.exam_mode` (`full`/`answer_sheet`), `QuestionType.bubble`, "apply a key to an empty exam creates bubble questions" | **Removed** (column + enum value dropped; old bubble questions become `text_mcq`) | SPEC exams are one question per screen from images/bank; mocks upload the real images + key (P4). **Kept** (owner): `parse_answer_key`, bulk question-image upload, answer-key preview/apply on exams with questions — reused by P2/P4 |
| Automatic points | `services/points.award`, lesson/attendance/exam awards, `point_ledger` table, `academy_settings.point_values`, settings "قواعد النقاط", student `/points` page, ledger-based leaderboard/points on dashboards and reports | **Removed** (table + column dropped) | SPEC §4: points are per group and manual only; replaced by `group_points` in P1 |
| Student calendar | `/calendar` page, `GET /me/calendar`, `services/calendar.py` | **Removed** | Not in SPEC or designs (student dock has no calendar; the live page gets a week strip in P5) |
| `/design` showcase page | `frontend/src/app/design`, proxy exception | **Removed** | Talent phase-1 approval artefact |
| Student type academy/external | `student_profiles.student_type`, filters, Excel column, report column, access rule | **Removed** (column dropped) | SPEC §1. Every student now follows the subscription status/expiry rule (what "external" meant), since the add-student design has subscription end + status for every student. Seed/dev students get a valid subscription end date (owner) |
| Free-text course subject/level | `courses.subject`, `courses.level`, course form inputs | **Replaced** by enums `courses.track` (`est`/`sat`) and `courses.stage` (`basics`/`advanced`) | SPEC §3 |
| Announcements + notifications | admin announcements, student notifications | **Kept** | The notifications bell is in Student-Home and Parent-Portal designs; announcements feed it |
| Admin dashboard, courses, live sessions, settings, admin accounts, audit log, backups, reports, Excel student import, attempt unlock/extra time | — | **Kept** | In SPEC/designs or needed by them (rail "الرئيسية", lessons, attendance, settings values SPEC names, P-SEC audit log) |
| Course accent colours | `courses.accent` | **Kept for now** | Cosmetic, not Talent-specific; revisited with the P1 course/group design |
| QR / check-in code / center attendance; "سنتر" wording | — | **Nothing to remove** | Not present (attendance sources are `self_join`/`admin`/`finalize`) |

### P0.5 slice A — extra decisions taken while removing

| # | Decision | Why | How to undo |
|---|---|---|---|
| P05-1 | **Also dropped `student_profiles.total_points`** (+ its index), beyond the list above. It was only the running total of `point_ledger`; removed from the student list/sort, Excel export and the delete preview | Nothing else wrote or read it once automatic points were gone | Downgrade `0010` recreates the column (filled with 0) |
| P05-2 | Migration 0001's hand-written SQL still names removed pieces (passages/ledger indexes, a passage trigger, `point_values` seed). Old migrations are never edited, so `alembic/env.py` wraps runs in `app/db/legacy_schema.py`, which puts those pieces back right after 0001's `create_all()`; 0009/0010 drop them again | Keeps fresh databases and `upgrade head` working without editing 0001 | Remove the wrapper once the migration chain is squashed |
| P05-3 | Applying an answer key to an exam with no questions → 422 `EXAM_HAS_NO_QUESTIONS` "ضيفي الأسئلة الأول وبعدين مفتاح الإجابة" (preview shows the same error and disables apply) | The empty-exam branch created answer-sheet bubble questions | n/a |
| P05-4 | Admin reports: sort dropdown removed (only name sort was left); exam runner is one column (`max-w-3xl`) now that there is no passage column; student bottom nav has 4 items until P1/P3 add the design's dock | Follow-ons of the removals | n/a |
| P05-5 | Clients that still send `exam_mode` are ignored, not rejected | Avoids breaking an open admin tab during the upgrade | n/a |
| P05-6 | Test fixture disposes pooled DB connections before each test | Schema is rebuilt per test; stale prepared plans caused a flaky "cached plan must not change result type" | `tests/conftest.py` |

## P-SEC

| # | Decision | Why | How to undo |
|---|---|---|---|
| SEC-1 | Account-wide lockout raised from 10 to 20 wrong passwords; a per (identifier, IP) block after 5 wrong passwords in 15 min does the real brute-force stopping. | With only an account lock, anyone who knows a student code (they are sequential, DS-000001…) could lock that student out. The pair block stops guessing without hurting the real student on another network. | `MAX_FAILED_LOGINS` in `services/auth_service.py`, `LOGIN_FAILURES_PER_IDENTIFIER_IP` in `core/rate_limit.py`. |
| SEC-2 | Per-request limits are fixed windows in process memory. | One backend process today (`--workers 1`); no paid services. The `RateLimitStore` interface is where a Redis store plugs in when there is more than one process. | Swap `rate_limiter = RateLimiter(RedisStore(...))`. |
| SEC-3 | Requests without an `Origin` header are allowed (the CSRF token still decides). Requests with an unknown `Origin` are refused. | Some same-origin requests and server-side callers send no Origin; refusing them would break things for no gain because the CSRF token is still required. | Remove `verify_origin` from `verify_csrf` in `core/csrf.py`. |
| SEC-4 | A rotated session's last access token stays valid until it expires (≤ 15 min); an explicit revoke (logout, password change, deactivation, reused refresh token) ends it at once. | Two open tabs refresh at slightly different times; killing the older tab's token on every rotation would bounce students to the login page. | `session_is_live` in `services/auth_service.py`. |
| SEC-5 | The Next proxy forwards the right-most `X-Forwarded-For` entry only (`TRUSTED_PROXY_HOPS=1`). | That entry is the one the hosting edge appended; everything left of it is client-controlled. Set `TRUSTED_PROXY_HOPS=2` once Cloudflare sits in front of the host. | `frontend/src/lib/client-ip.ts`. |
| SEC-6 | A student asking for a lesson, its progress, a material or a recording they can't see gets **404** (was 403 for progress/download). | One answer for "doesn't exist" and "not yours" means ids can't be probed; the lesson page already did this. | `_student_lesson` in `services/lessons.py`. |
| SEC-7 | **Bunny Stream** is the recommended video host; signed embeds are implemented for it. Cloudflare Stream links are recognised but play unsigned until its signing key + `cryptography` are added. | Bunny's embed token is a plain SHA-256 (no new dependency, cheap per GB); Cloudflare signing needs RS256 keys. No paid service is turned on here. | `services/video.py`; SECURITY.md "Video plan". |
| SEC-8 | `is_downloadable = false` now means "opens in the browser" (`inline`), not "can't be saved". | Anything a browser can show can be saved; real protection is the signed video + watermark. | `disposition` in `services/lessons.py`. |
| SEC-9 | Recordings that can't be embedded (Zoom cloud links etc.) open through `/me/.../recording`, an audited redirect. The final link is still visible in the browser after the click. | The link never sits in API JSON or caches, and every open is logged with who opened it. | `recording_redirect_url` in `services/lessons.py` / `live_sessions.py`. |
| SEC-10 | The IDOR sweep reads the route list from the OpenAPI schema. | FastAPI 0.168 nests included routers, so `app.routes` no longer lists them; a route hidden from the schema would be missed by the sweep. | `_api_routes` in `tests/test_security_p2.py`. |
| SEC-11 | Uploaded images are re-encoded (JPEG quality 88, WEBP 85, PNG optimised) instead of stored byte-for-byte. | Strips EXIF/GPS and hidden payloads and proves the file really is an image. A small quality loss on JPEG covers is acceptable. | `_reencode_image` in `services/storage_r2.py`. |
| SEC-12 | PDFs with script/launch/embedded-file markers are refused instead of cleaned. | No PDF library that can rewrite files is installed (pikepdf/qpdf would be new dependencies); real course PDFs don't need those features. | `_PDF_ACTIVE_MARKERS` in `services/storage_r2.py`. |
| SEC-13 | Excel escaping uses a leading `'` (OWASP) except for plain numbers/phone numbers. | Keeps "+20 …" phones and negative numbers readable while stopping `=`, `@`, `+cmd`, `-2+3+cmd|…` payloads. | `services/excel_safe.py`. |
| SEC-14 | Admin actions without their own audit entry are logged generically (method + path) by a middleware instead of adding actor/request to ~15 course-builder functions. | One place covers every current and future admin route; specific entries stay where they exist. | `services/admin_audit.py`. |
| SEC-15 | Pages use a static Content-Security-Policy that still allows inline scripts (no per-request nonces). Everything else is locked: `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`, frames only from the video hosts. | Next 16's own guide: nonces force every page to render on each request (no static pages, no CDN caching). The App Router's inline RSC payload and our pre-paint theme script are inline scripts. React escapes all rendered text, so the remaining XSS risk is small. | Nonces: move the header into `proxy.ts` as in `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`; or try the experimental SRI option there. |
| SEC-16 | The pages' `img-src` allows any `https:` host. | Covers, logos and question images are short-lived signed storage URLs, and the storage host differs per deployment (R2 bucket domain or MinIO). | Put the exact storage host in `next.config.ts` (build-time env). |
| SEC-17 | `/public/branding` is sent with `Cache-Control: public, no-cache` and an `ETag` (unchanged → 304 with no body), not with a `max-age`. In the app it is kept for the whole visit and refetched only after an Appearance/settings save. | A saved theme or logo must show at once for every visitor. `no-cache` still saves the body on every repeat visit. | `BRANDING_CACHE_CONTROL` in `api/v1/public.py`; `staleTime` in `hooks/use-branding.ts`. |
| SEC-18 | Query defaults: data is fresh for 60 s, no refetch on tab focus, no retry on 4xx (one retry on network errors and 5xx). Only the student live page (30 s, plus focus refetch) and the admin live roster (30 s, only from 15 min before start until the end) poll, and both pause while the tab is hidden. | The SPEC rule "polling only on the live page and live roster". A 4xx is an answer, so retrying it only doubles the load and the rate-limit hits. | `src/lib/query-defaults.ts`, `src/app/providers.tsx`. |
| SEC-19 | `get_current_user` loads the user and the session in one outer-join query. | Part 1's session check added a query to every authenticated request; this removes it again. | Call `session_is_live` again in `api/deps.py`. |
| SEC-20 | The benchmark reports the median SQL statements per request (and the max separately) and the median p50/p95 of three alternating before/after runs on the same dataset (the baseline code `9bfa39f` runs from a temporary git worktree). Runs taken while the laptop was swapping are dropped. | APScheduler jobs share the engine and can add statements to one timed request. On a busy laptop two runs of the same code differ by 2–5× in time. | `bench/bench_endpoints.py`. |
| SEC-21 | Three lists stay unpaginated: admin courses, one exam's results, and live sessions (admin and student). | One teacher has a handful of courses; an exam's results are one row per student (the same rows as its Excel export); live sessions are already filtered by date range (admin) or status (student), and run about 3 a week. Paging them would change the designs' screens for no real saving. | Wrap them in `Page[...]` like `/admin/exams` when one passes a few hundred rows. |
| SEC-22 | Vulnerable dependencies are upgraded within ranges that keep working code: Pillow 13 (was capped below 12), pytest 9 with pytest-asyncio 1.x, Next.js 16.5.2 (still pinned exactly, as before), zod 4.6.7, and `npm audit fix` without `--force`. | pip-audit and npm audit reported critical/high findings; every fix was available without a major-version jump of our direct dependencies (Pillow 12→13 is the exception and passes the full suite, including the image re-encoding tests). | Revert the pins in `backend/pyproject.toml` / `frontend/package.json` and the lockfile (not advised: the old versions have known critical issues). |

## P1

| # | Decision | Why | How to undo |
|---|---|---|---|
| P1-1 | **A student is in one group at a time.** A unique index on `group_memberships.user_id`. Adding a student to a group (group page, bulk action) **moves** them from their old group, points included. "Add by grade" only adds students without a group. A new student gets at most one group. Migration 0013 keeps each student's newest membership if they had several (dev data only). | SPEC §3: "a student is in one stage at a time, given by their group's course"; §4: "moving a student to another group moves their points row". | Drop `uq_group_membership_user` and restore plain inserts in `group_points.place_in_group`. |
| P1-2 | The group's current course is `student_groups.course_id`. Setting it, or promoting, also grants that course to the group. **Earlier course grants stay.** | SPEC §3: "Basics results stay saved and visible after the move". The existing access rules work through group grants. | Remove the old grant in `groups._set_course`. |
| P1-3 | Promote picks the advanced course of the same track automatically when there is exactly one. With several, it answers 409 with the list and the admin picks. With none, it answers 409 "make one first". | SPEC §4 names "the advanced course of the same track". Guessing between two advanced courses could move a whole group to the wrong one. | `groups.promote`. |
| P1-4 | Leaderboard trend: just before the **first points edit of each week** (Saturday–Friday, Cairo time) the group's standings are saved. Trend = rank then − rank now. With no edit yet this week every trend is 0, and a student who joined after the snapshot shows as new (no arrow). Older weeks are deleted. No scheduled job. | SPEC §4 offers a snapshot table. Writing it when something changes is exact and needs no scheduler. Snapshotting on membership changes gave half-taken snapshots during bulk adds. | `group_points._ensure_week_snapshot`; a weekly APScheduler job could replace it. |
| P1-5 | Ties share a rank (1, 2, 2, 4), ordered by name inside a tie. | Fair for equal points; matches "4 من 24". | `group_points._ranked`. |
| P1-6 | Group card numbers. Basics progress = lessons finished per student, out of the course's lessons. Advanced progress = exams solved per student, out of its published exams. Attendance = present + late over all marked rows of the course's sessions for that group, the same rate students see. Average = mean % of finished attempts on the course's exams (scaled scores come in P4). | The design shows these numbers but doesn't define them. These are the closest measures the data already has. | `services/group_stats.py`. |
| P1-7 | Removing a student from a group keeps their points row, so it comes back if they rejoin. | Points are hand-entered work; an accidental removal shouldn't erase them. | `group_points.remove_from_group`. |
| P1-8 | The student's points card is hidden while their access is blocked (expired, pending or suspended subscription), like the rest of the dashboard content. | Same rule as courses, sessions and exams on that screen. | `services/dashboard.get_dashboard`. |
| P1-9 | Sticker thresholds are `academy_settings.sticker_thresholds` (five increasing numbers; default 250/500/1000/1500/2000), edited by the primary admin in Settings. The names are fixed in code. "Next sticker" progress runs from the previous threshold to the next, as in the design (1,240 points → 48% towards 1,500). | SPEC §4: "thresholds editable in settings". | `core/stickers.py`, `schemas/settings.py`. |
