# Security — Dr. Soad Hassan Platform

Status: **P-SEC complete (2026-12-16)**; §4 lists the rules every later phase keeps. This file lists what the platform does to stay safe, what was
found in the audit before P-SEC, and what changed. Keep it updated in every later phase.

## 1. Audit before P-SEC (2026-12-13, code at P0)

Paths are relative to `backend/app` unless they start with `frontend/`.

### High
| # | Finding | Where |
|---|---|---|
| A1 | `GET /public/logo/{file_id}` (no auth) signs **any** file id — materials, question images | `api/v1/public.py:40`, `services/files.py:61` |
| A2 | `GET /me/leaderboard?course_id=` checks only the academy, not the student's access → names + points of any course | `api/v1/me_dashboard.py:35`, `services/points.py:136` (removed with automatic points in P0.5) |
| A3 | `GET /me/attempts/{id}` returns the full question set for a **granted** attempt before the clock starts, and keeps returning questions after submit | `services/student_exams.py:336` |
| A4 | Excel exports write user text starting with `=` as a live formula (no escaping anywhere) | `services/excel_style.py:70`, `services/exams.py:663` |
| A5 | No CSP / frame-ancestors / Permissions-Policy anywhere; no headers on Next-served pages | `main.py:48`, `frontend/next.config.ts` |
| A6 | Rate-limiter buckets are never evicted (attacker-controlled memory growth); only login + autosave are limited; 429 has no `Retry-After` | `core/rate_limit.py:24` |
| A7 | Client IP is spoofable: uvicorn trusts XFF from anyone, and the Next proxy forwards the client's `x-forwarded-for`; the audit log also stores the raw XFF | `backend/Dockerfile:22`, `frontend/src/app/api/[...path]/route.ts:22`, `services/audit.py:27` |

### Medium
| # | Finding | Where |
|---|---|---|
| B1 | Change-password has no attempt limit / lockout; it also upgrades a non-"remember" session to 30 days | `api/v1/auth.py:98-121` |
| B2 | Login: unknown/locked accounts skip argon2 (timing reveals existence); both buckets count successful logins; identifier bucket not stripped; login/lockout not audited | `services/auth_service.py:60-84`, `api/v1/auth.py:48` |
| B3 | Access token `sid` never checked against `auth_sessions` → valid up to 15 min after logout/reset; deactivation doesn't revoke sessions | `api/deps.py:16`, `services/students.py:328`, `services/settings_svc.py:191` |
| B4 | Lesson API returns the raw `recording_url`; material files signed even when `is_downloadable=false`; no published check on progress/download | `services/lessons.py:174-280` |
| B5 | No scheme validation on recording/material/join/WhatsApp URLs (javascript: possible); live page does `location.assign(join_url)` | `schemas/courses.py:120-135`, `schemas/live.py`, `frontend/src/app/(student)/live/page.tsx:33` |
| B6 | Uploads: size checked after reading the whole file; no server re-encode (EXIF kept); trailing bytes after a valid header accepted | `api/v1/files.py:24`, `services/storage_r2.py:40` |
| B7 | `cover_file_id` / material `file_id` not checked for purpose/academy; bulk action doesn't check group/course academy | `services/courses.py:161,338`, `services/students.py:412` |
| B8 | Excel import: whole sheet loaded before the 2,000-row cap (extra rows silently dropped); corrupt xlsx → 500; commit body has no row limit (argon2 per row) | `services/students_excel.py:71-192`, `schemas/students.py:134` |
| B9 | Logout has no CSRF; no Origin check although `.env.example` says so | `api/v1/auth.py:85`, `core/csrf.py` |
| B10 | Assistants can read every admin email and the full audit log with IPs | `api/v1/admin_settings.py:48,90` |
| B11 | Admin actions not audited: course builder (sections/lessons/materials incl. URLs), uploads, all exports, auto-submit, auth events | `services/courses.py:256-376`, … |

### Good already
- Every settings/appearance/admin-account write is `require_primary_admin`; every admin route is academy-scoped.
- Student attempt routes check `attempt.user_id == user.id`; correct answers never reach students (no review yet).
- Uploads sniff magic bytes (PDF/PNG/JPEG/WebP only; SVG/HTML/GIF rejected); private bucket with presigned URLs.
- Login lockout (10 failures → 15 min), refresh-token rotation with family revocation, argon2, CSRF double submit.
- Cookies HttpOnly (access/refresh), Secure in production, SameSite=Lax; production config refuses dev secrets.
- No secrets in git history; `.env*` ignored except the three examples.

### Request volume before P-SEC (static count of API calls on page load)
| Page | Calls |
|---|---|
| Student dashboard | 4 (`/auth/me`, `/public/branding`, `/me/dashboard`, `/me/leaderboard` waterfall) + logo redirect + covers |
| Exam attempt / result | 3 (`/auth/me`, `/public/branding`, `/me/attempts/{id}`); result comes from the submit response |
| Admin dashboard | 3 |
Query defaults: `staleTime 30s`, `retry 1` (also on 4xx), `refetchOnWindowFocus` true; only `/live` polls (30 s).

### Endpoint latency before P-SEC (at commit `9bfa39f`, `scripts/bench-backend-docker.sh`)
In-process (TestClient, no network), 300 students / 900 attempts / 18,000 answers / 1,500 attendance rows,
60 timed requests per endpoint after 3 warm-ups, on the dev laptop.

| who | endpoint | p50 ms | p95 ms | SQL / request |
|---|---|---|---|---|
| student | `/auth/me` | 12.5 | 20.1 | 2 |
| student | `/public/branding` | 9.7 | 16.5 | 1 |
| student | `/me/dashboard` | 36.0 | 64.6 | 23 |
| student | `/me/courses` | 23.9 | 37.3 | 7 |
| student | `/me/courses/{id}` | 17.5 | 24.8 | 9 |
| student | `/me/lessons` | 25.7 | 40.8 | 8 |
| student | `/me/exams` | 17.2 | 44.0 | 11 |
| student | `/me/attempts/{id}` | 16.1 | 38.4 | 7 |
| student | `/me/live-sessions` | 18.3 | 43.4 | 9 |
| student | `/me/notifications` | 23.9 | 37.0 | 7 |
| admin | `/admin/dashboard` | 32.3 | 63.9 | 18 |
| admin | `/admin/students?page_size=25` | 16.0 | 34.8 | 6 |
| admin | `/admin/reports/students?page_size=25` | 21.2 | 48.2 | 9 |
| admin | `/admin/exams` | 21.5 | 31.8 | 7 |
| admin | `/admin/exams/{id}/results` | 46.9 | 81.3 | 6 |
| admin | `/admin/live-sessions/{id}/attendance` | 60.8 | 101.3 | 14 |
| admin | `/admin/groups` | 37.5 | 59.7 | 16 |
| admin | `/admin/courses` | 48.2 | 78.8 | 7 |

Page-load API calls after P0.5 (P0.5 removed the dashboard's leaderboard call): student home 3
(`/auth/me`, `/public/branding`, `/me/dashboard`) + logo redirect + covers; exam result 3
(`/auth/me`, `/public/branding`, `/me/attempts/{id}`) + every question image preloaded.

## 2. P-SEC plan
1. **Authz**: fix A1 (logo route only signs the current settings logo), A3 (granted attempt → no questions until start), B4, B7, B10; IDOR test per endpoint family (student ↔ other student, assistant ↔ settings/admins, anonymous).
2. **Brute force**: limits + lockout on login, refresh, change-password (and parent login later); constant-time login path; audit auth events.
3. **Uploads**: stream with size cap, magic + full decode, server re-encode images (Pillow, strips EXIF), reject SVG/HTML, short-lived signed URLs; video URLs never returned raw (signed/embedded only; plan for Bunny/Cloudflare Stream + moving watermark in P5).
4. **Exams**: correct answers only after submit (result report P3), one attempt for challenges (P7), practice exams owner-only (P3).
5. **Excel**: escape `= + - @` (and tab/CR) in every export; import validates every row, caps size/rows before loading, rejects corrupt files with 422, commit row limit.
6. **Headers**: CSP (nonce or hashed inline theme script; YouTube/Drive frames), HSTS, frame-ancestors 'none', Referrer-Policy, nosniff, Permissions-Policy on both Next and API.
7. **Cookies/CSRF**: keep; add CSRF/Origin check to logout; don't upgrade session lifetime on password change.
8. **Audit**: course builder, uploads, exports, auth events, points edits / attendance overrides (as they're built).
9. **Rate limits**: pluggable store (memory with eviction now, Redis later), per-user + per-IP on every route, stricter for writes/uploads/exports/exam events, 429 + `Retry-After`; trusted-proxy IP handling.
10. **Fewer requests**: aggregated screen endpoints, tuned query defaults (no 4xx retry, no focus refetch on heavy pages, polling only on live pages and paused when hidden), N+1 checks, pagination, indexes, Cache-Control/ETag on public branding; before/after numbers.
11. `pip-audit` + `npm audit` (fix high/critical).

## 3. What P-SEC changed

### Part 1/5 — rate limits and auth hardening

| Area | Now | Where |
|---|---|---|
| Rate limits on every route | Per-user (logged in) **and** per-IP fixed windows, picked by category. Over the limit → **429** + `Retry-After` (seconds) + `details.retry_after`. | `core/rate_limit.py` (`POLICIES`, `classify`), middleware in `main.py` |
| Limits (per minute, user / IP) | public 120/IP · refresh 30/IP · read 600 / 1200 · write 120 / 240 · exam events 90 / 300 · upload 30 / 60 · export 10 / 30 | `POLICIES` |
| Store | `RateLimitStore` interface; `MemoryStore` sweeps expired windows every 30 s and caps keys at 50,000 (least recently hit dropped first). A Redis store can replace it without touching callers. | `core/rate_limit.py` |
| Login brute force | 20/min per IP, 5/min per identifier (trimmed + lower-cased, so spacing/case can't dodge it), and **5 wrong passwords per (identifier, IP) → that pair waits 15 min** (`LOGIN_TEMPORARILY_BLOCKED`). The account-wide lock moved from 10 to **20** failures so one attacker can't cheaply lock a student out. | `api/v1/auth.py`, `services/auth_service.py` |
| Login timing | Unknown and locked accounts still run one argon2 verify against a dummy hash. | `auth_service._burn_password_check` |
| Change password | 5 attempts / 15 min per user (every attempt counts). Keeps the device's "remember me" choice (a browser-session login no longer becomes a 30-day one). | `api/v1/auth.py` |
| Refresh | 30/min per IP. Reusing a rotated refresh token revokes the family **and is audited** (`auth.refresh_reuse`). | `auth_service.rotate_session` |
| Session revocation | Every access token's `sid` is checked against `auth_sessions`. Logout, password change/reset and **deactivation** (single + bulk, students and assistants) revoke sessions, and the access token stops working at once (`SESSION_REVOKED`), not after 15 min. A normal rotation keeps the previous access token valid until it expires (two tabs). | `api/deps.py`, `auth_service.session_is_live` |
| Logout | Needs the CSRF token when a session exists, so a cross-site form can't log someone out. Ends the whole login (current + rotated sessions). | `api/v1/auth.py` |
| Origin check | Unsafe requests that carry an `Origin` header must come from `FRONTEND_URL`, `https://PUBLIC_DOMAIN` or `EXTRA_ALLOWED_ORIGINS`, else 403 `ORIGIN_NOT_ALLOWED`. The CSRF token check still applies. | `core/csrf.py` |
| Client IP | The Next proxy forwards exactly one IP: the right-most `X-Forwarded-For` entry (written by our edge; `TRUSTED_PROXY_HOPS`, default 1) and drops client-sent `X-Real-IP`/`Forwarded`/`CF-Connecting-IP`. The audit log stores the resolved socket peer, not the raw header. uvicorn's trusted proxies come from `FORWARDED_ALLOW_IPS` (default `*`: **the backend must only be reachable through the frontend's private network**). | `frontend/src/lib/client-ip.ts`, `services/audit.py`, `backend/Dockerfile` |
| API headers | `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `Cache-Control: no-store` (unless a route sets its own), `Permissions-Policy`, `Cross-Origin-Opener-Policy`, plus the existing nosniff / DENY / Referrer-Policy / HSTS (production). | `main.py` |
| API docs | `/docs` and `/openapi.json` are off in production. | `main.py` |
| Audit | `auth.login`, `auth.login_failed` (identifier, reason, locked_now), `auth.change_password_failed`, `auth.refresh_reuse` added. | `api/v1/auth.py`, `auth_service.py` |
| Bench switch | `RATE_LIMIT_ENABLED=false` turns the per-request limits off (benchmark only). | `core/config.py` |

Tests: `backend/tests/test_security_p1.py` (12), `frontend/unit/client-ip.test.ts` (5).

### Part 2/5 — authorization fixes

| Finding | Now | Where |
|---|---|---|
| A1 public logo | `/public/logo/{id}` signs only the academy's **current** logo; any other file id → 404. The redirect may be cached 5 min. | `api/v1/public.py` |
| A3 attempt payload | `GET /me/attempts/{id}` returns questions (and signs their images) **only while the attempt is in progress**. Granted (clock not started), locked, submitted and expired attempts return no questions and no saved answers. The runner shows "المحاولة لسه ما بدأتش" for a granted one. | `services/student_exams.py`, attempt page |
| B4 lesson video | The lesson JSON never carries the stored recording link. `services/video.py` returns: **Bunny Stream** signed embed (`token = sha256(key + video_id + expires)`, 3 h); Cloudflare Stream / YouTube / Drive embed URLs; anything else (Zoom cloud recordings, other links) gets `open_url` = `/me/lessons/{id}/recording`, an access-checked, audited 302. Live-session recordings use the same pattern (`recording_open_url` → `/me/live-sessions/{id}/recording`). A **moving watermark** (student code + name) floats over the player and changes position every 7 s. | `services/video.py`, `services/lessons.py`, `services/live_sessions.py`, `components/lesson/moving-watermark.tsx` |
| B4 materials | View-only files are signed `Content-Disposition: inline`, downloadable ones `attachment`. Progress, downloads and recordings all use one check: lesson exists, course **published**, student has access; otherwise the same 404 (ids can't be probed). | `services/lessons.py` |
| B5 links | Recording, material, join and WhatsApp links must be `http(s)` with a host (422 otherwise; `""` still clears). The frontend also only follows `http(s)` links (`safeHref`) for rows saved earlier. | `schemas/common.py` `HttpUrlStr`, `frontend/src/lib/safe-url.ts` |
| B7 file ids | A course cover must be one of this academy's `course_cover` uploads and a material file a `material_pdf` upload (422 `FILE_INVALID`). The student bulk action checks that its group/course belongs to the academy. | `services/files.py` `require_file`, `services/courses.py`, `services/students.py` |
| B10 assistants | `GET /admin/admins` and `GET /admin/audit-log` are primary-admin only; the settings page hides those tabs for assistants. | `api/v1/admin_settings.py`, `admin/settings/page.tsx` |
| IDOR sweep | A test walks **every** API route (from the OpenAPI schema): anonymous → 401/403 except the 6 public ones; a student → 403 on every `/admin/*` route; another student → 404 on someone else's attempt (read, answers, events, submit). | `tests/test_security_p2.py` |

#### Zoom recordings in the lesson page (Phase R2, supersedes the Bunny plan below for lessons)
- Lessons are linked to a Zoom cloud recording by meeting UUID + file id; the lesson never stores a
  download URL. The student's player gets `/api/v1/storage/zoom/recording.mp4?token=…` from
  `GET /me/lessons/{id}/playback` (access-checked, rate-limited).
- The token is a JWT (`type: "zoom_access"`, audience `zoom-stream`, at most 6 h) for one student,
  one lesson and one login (refresh-token family). The stream also requires the browser's own login
  cookie to be the same student's same login, and the login to be live: logout, password change or
  deactivation stop its links. The audience keeps it from working as an access token and the other
  way round.
- The server asks Zoom for the download URL and streams the bytes (Range supported); the browser
  never sees the Zoom URL or the Zoom access token, and is never redirected to Zoom.
  `Cache-Control: private, no-store`. Streams are capped per student (2) and in total.
- **This is not DRM.** The player sets `controlsList="nodownload"`, disables picture-in-picture
  and the right-click menu, and keeps the moving watermark (student code + name + date) on top,
  in full screen too. That deters casual copying; a student who records the screen can still copy
  a lesson, and the watermark identifies whose account it came from.
- CSP: `script-src` also allows `https://www.youtube.com`, for the IFrame Player API that tracks a
  YouTube lesson's watch (loaded on YouTube lessons only). Videos still play only in the listed
  `frame-src` hosts and same-origin `media-src`.

#### Video plan (Bunny Stream recommended)
1. Create a Bunny Stream library, upload lesson videos, turn on **Token authentication** for embeds, and put the key in `BUNNY_STREAM_TOKEN_KEY`.
2. Paste the video's `https://iframe.mediadelivery.net/embed/<library>/<video>` link as the lesson's recording; students get a 3-hour signed embed.
3. In the Bunny library, allow only the platform's domain (referrer allow-list), turn off direct play / MP4 fallback, and optionally enable MediaCage DRM.
4. Cloudflare Stream works as an alternative: links are recognised today; signed playback needs its RS256 signing key (`kid` + PEM) and the `cryptography` package (one more dependency), then `video.playback` returns `https://iframe.videodelivery.net/<signed-jwt>`.
5. YouTube links stay possible, but anyone with the id can watch an unlisted video; use them only for free content.

Tests: `backend/tests/test_security_p2.py` (15), `frontend/unit/safe-url.test.ts` (2).

### Part 3/5 — uploads, Excel, admin audit

| Finding | Now | Where |
|---|---|---|
| B6 upload size | Request bodies over the route's limit are refused with **413** before parsing (from `Content-Length`; a body sent without one is counted and refused with 400/413). Limits: file upload 21 MB, question images 9 MB, import 3 MB, any JSON body 2 MB. Files are read in 64 KB chunks and stop at the purpose's limit (`read_capped`). | `core/uploads.py`, `main.py` |
| B6 file content | Type comes from magic bytes only (SVG, HTML and anything unknown are refused). **Images are decoded and re-encoded** with Pillow: EXIF (GPS, camera), colour profiles, comments and anything appended after the image are dropped; > 40 MP refused (decompression bombs); header-only fakes → `FILE_CORRUPT`. **PDFs** must end with `%%EOF` and must not contain `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia` or `/XFA` (`PDF_ACTIVE_CONTENT`). This is a heuristic: compressed object streams can hide those names, so PDFs are also served only from the storage origin with a short signed URL. | `services/storage_r2.py` `sanitize_upload` |
| A4 Excel export | Every workbook is saved through `save_workbook`: all text cells are stored as text, and text starting with `=` `+` `-` `@` (or tab/CR/LF) gets a leading `'`. Plain numbers and phone numbers stay as they are. There are no CSV exports. | `services/excel_safe.py` (7 save sites) |
| B8 Excel import | xlsx zips are checked before opening (≤ 40 MB unpacked, ≤ 200 entries); a corrupt file or non-UTF-8 CSV → 422 with a clear message instead of 500; rows are read lazily and a file with more than 2,000 students is refused (no longer silently cut); ≤ 30 columns, cells cut at 300 characters; the commit body is capped at 2,000 rows. | `services/students_excel.py`, `schemas/students.py` |
| B11 admin audit | Routes that already write their own audit entry keep it. Every other successful admin write (course builder: sections, lessons, materials and their links, uploads, …) gets an `admin.write` row with method + path, and every export an `admin.export` row. Routes marked by `record_audit` are not logged twice. Recording opens are audited (part 2); login events too (part 1). The auto-submit job's submits are recorded on the attempt (`submit_source`). | `services/admin_audit.py`, `services/audit.py`, `main.py` |

Tests: `backend/tests/test_security_p3.py` (8); upload tests now use real images (`tests/images.py`).

### Part 4/5 — fewer requests, fewer queries, page headers

| Area | Now | Where |
|---|---|---|
| Every signed-in request | The user and their session are loaded in **one** query (part 1's session check had added a second one). | `api/deps.py`, `services/auth_service.session_row_is_live` |
| Student home `/me/dashboard` | One `UNION` query for course grants (direct + group), reusing the group ids already loaded; course titles reused from the course cards instead of being fetched again for sessions and exams; recent results join the exam title. The grants change also saves a query on every course-access check. | `services/access.py`, `services/dashboard.py` |
| `/admin/groups` | N+1 removed: member counts in one `GROUP BY`, courses in one `IN` query. Now 5 statements for any number of groups. | `services/groups._to_outs` |
| Attendance sheet | The roster is computed once and reused. | `services/live_sessions.attendance_sheet` |
| Admin dashboard | Counts that share a table are one `COUNT(*) FILTER (…)` query. | `services/admin_dashboard.py` |
| Branding | `ETag` + `Cache-Control: public, no-cache`: a repeat visit gets **304 with no body** when nothing changed. The app keeps it for the whole visit and refetches only after an Appearance/settings save. | `api/v1/public.py`, `hooks/use-branding.ts` |
| Query defaults | Fresh for 60 s; **no refetch on tab focus**; **no retry on 4xx** (one retry on network errors and 5xx). Polling only on the admin live roster (15 s since P5, SPEC §10; only from 15 min before start until the end); the student live page polled every 30 s until P5 and now runs on its own clock (no polling), both paused while the tab is hidden. | `src/lib/query-defaults.ts`, `providers.tsx`, live hooks |
| Page headers (A5) | Pages now send CSP (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri`/`form-action 'self'`, `connect-src 'self'`, frames only from Bunny / Cloudflare Stream / YouTube-nocookie / Drive), HSTS (production), nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP. Static CSP without nonces (DECISIONS SEC-15). `ALLOW_HTTP_PREVIEW=1` at build time drops the HTTPS-only headers for a local http preview. | `frontend/next.config.ts` |
| Indexes | Checked every hot per-student filter: all foreign keys used (`user_id`, `exam_id`, `group_id`, `course_id`, `live_session_id`) are indexed; logins use the unique `(academy_id, student_code)` and partial email indexes; audit/job lookups are indexed. No new index needed. | `app/models/*` |
| Pagination | Students, reports, exams, groups, announcements, notifications and audit log are paged. Courses (a handful), one exam's results (one row per student, same as its Excel) and live sessions (date/status filtered) stay plain lists (DECISIONS SEC-21). | — |

#### Requests per screen (browser → API)

| Screen and moment | Before P-SEC | After |
|---|---|---|
| Student home, first open | 3 (`/auth/me`, `/public/branding`, `/me/dashboard`) | 3; branding answers 304 with no body when unchanged |
| Student home, every return to the tab (after 30 s) | 2 (`/auth/me`, `/me/dashboard`), 3 once branding is 5 min old | **0** |
| Student home, opened again inside the app | 2 after 30 s | 0 within 60 s, then 2 (branding never) |
| Exam result, first open | 3 (`/auth/me`, `/public/branding`, `/me/attempts/{id}`) | 3; branding 304 |
| Exam result, every return to the tab (after 30 s) | 1 (`/auth/me`) | **0** |
| A 4xx answer on a default query | sent twice (`retry: 1`) | once |
| Admin live roster | no refresh (manual reload) | every 30 s (15 s since P5), only while the session runs and the tab is visible |

Example: a student who opens home, switches to WhatsApp 5 times during a 20-minute study session and comes back each time used to cause about 3 + 5 × 2 = **13** API calls; now **3**.

#### Endpoint latency and SQL, before vs after
Same dataset and method as §1 (300 students, 900 attempts, 18,000 answers; in-process, 60 timed requests per
endpoint). **Before** is the pre-P-SEC code (`9bfa39f`) and **after** is this part's code, run alternately three
times each on the same quiet laptop; the table shows the median of the three runs. SQL is the median number of
statements per request.

| who | endpoint | SQL before | SQL after | p50 ms before | p50 ms after | p95 ms before | p95 ms after |
|---|---|---:|---:|---:|---:|---:|---:|
| student | `/auth/me` | 2 | 2 | 5.9 | 7.0 | 7.4 | 9.6 |
| student | `/public/branding` | 1 | 1 | 4.2 | 5.4 | 5.5 | 6.1 |
| student | `/me/dashboard` | 23 | 19 | 22.2 | 23.2 | 36.3 | 29.4 |
| student | `/me/courses` | 7 | 6 | 10.5 | 11.4 | 14.4 | 14.2 |
| student | `/me/courses/{id}` | 9 | 8 | 12.7 | 13.7 | 21.4 | 17.8 |
| student | `/me/lessons` | 8 | 7 | 10.7 | 11.9 | 12.6 | 14.6 |
| student | `/me/exams` | 11 | 10 | 12.9 | 14.1 | 17.0 | 17.8 |
| student | `/me/attempts/{id}` | 7 | 4 | 11.2 | 8.6 | 14.0 | 12.7 |
| student | `/me/live-sessions` | 9 | 8 | 12.2 | 12.7 | 15.1 | 15.8 |
| student | `/me/notifications` | 7 | 6 | 11.3 | 11.3 | 13.4 | 15.5 |
| admin | `/admin/dashboard` | 18 | 11 | 18.0 | 15.5 | 23.8 | 20.6 |
| admin | `/admin/students?page_size=25` | 6 | 6 | 11.8 | 12.6 | 13.3 | 16.7 |
| admin | `/admin/reports/students?page_size=25` | 9 | 9 | 16.8 | 16.7 | 21.1 | 22.5 |
| admin | `/admin/exams` | 7 | 7 | 11.5 | 11.7 | 23.7 | 13.9 |
| admin | `/admin/exams/{id}/results` | 6 | 6 | 22.5 | 22.5 | 27.7 | 26.8 |
| admin | `/admin/live-sessions/{id}/attendance` | 14 | 9 | 30.7 | 20.6 | 40.6 | 26.9 |
| admin | `/admin/groups` | 15 | 5 | 14.4 | 9.6 | 19.5 | 13.4 |
| admin | `/admin/courses` | 7 | 7 | 15.6 | 24.4 | 26.1 | 29.1 |

Reading the numbers:
- Fewer statements wherever a screen was reworked: groups 15 → 5, attendance 14 → 9, admin dashboard 18 → 11,
  student home 23 → 19, exam result 7 → 4 (part 2: a submitted attempt no longer loads its questions); every
  student page −1 (one `UNION` for course grants). Parts 1–3 added no statements: the session check from part 1
  shares the user query.
- Clear time gains on those screens: attendance p95 40.6 → 26.9 ms, groups 19.5 → 13.4, student home 36.3 → 29.4,
  admin dashboard 23.8 → 20.6.
- Simple endpoints are about 1–2 ms slower: that is the cost of the rate limiter, security headers, body-size
  and admin-audit middlewares from parts 1–3.
- Other differences are noise: on this laptop one endpoint's p50 can move between runs by ±10 ms
  (`/admin/courses` went 13.6–23.6 ms before and 14.8–25.7 after with the same code path).
- §1's older "before" table was measured on another day under different load, so compare within this table only.

Tests: `backend/tests/test_perf_p4.py` (4: branding ETag/304, groups query count flat, one auth query, student
home doesn't refetch); `frontend/unit/query-defaults.test.ts` (2).

### Part 5/5 — dependencies and final checks

| Check | Found | Now |
|---|---|---|
| `pip-audit` (inside `drsoad-backend-test`, 85 packages) | Pillow 11.3.0: 76 advisories (out-of-bounds write, decompression bombs, …), fixed in 13.0.0 and blocked by our pin `<12`; pytest 8.4.2: PYSEC-2026-1845 (dev only). | `pillow>=13.0.0,<14`, `pytest>=9.0.3,<10` (+ `pytest-asyncio>=1.2,<2`, the first line that supports pytest 9). **No known vulnerabilities.** |
| `npm audit` (446 packages) | 2 critical (Next.js 16.3.4: RCE in `next/og`, cache poisoning; cross-spawn command injection on Windows), 2 high (zod memory exhaustion; source-map-js), 8 moderate (typescript-eslint/minimatch, semver). | Next.js and `eslint-config-next` 16.5.2 (exact pins kept), zod 4.6.7, `npm audit fix` for the rest (no major bumps). **0 vulnerabilities.** The app uses neither `next/og` nor `"use cache"`. |
| Secrets | Scan of every tracked file for cloud keys, private keys, tokens and assigned secrets. | Nothing found; only the three `*.env.example` files are tracked. |
| Test image | Built by hand (only a comment said how). | `backend/Dockerfile.test` (backend image + dev extras + pip-audit). |
| Test isolation | `cached plan must not change result type` once on the new image: the admin-audit middleware's own `SessionLocal` kept pooled connections across tests while the schema was rebuilt. | `tests/conftest.py` also disposes the app engine before each test. Test-only; production never rebuilds the schema under a running process. |

Final checks: backend **279 passed** (5 batches, new image), frontend unit 16/16, lint clean, build OK on Next 16.5.2.

#### Audit findings: where each one was fixed

| Finding | Status |
|---|---|
| A1 logo signs any file | Fixed (part 2) |
| A2 leaderboard of any course | Gone: automatic points and the leaderboard were removed in P0.5 |
| A3 questions before start / after submit | Fixed (part 2) |
| A4 Excel formulas | Fixed (part 3) |
| A5 headers | Fixed: API (part 1), pages (part 4) |
| A6 rate limiter | Fixed (part 1) |
| A7 spoofable client IP | Fixed (part 1) |
| B1 change-password | Fixed (part 1) |
| B2 login timing / audit | Fixed (part 1) |
| B3 session not checked | Fixed (part 1; one query since part 4) |
| B4 raw recording URL | Fixed (part 2) |
| B5 URL schemes | Fixed (part 2) |
| B6 uploads | Fixed (part 3) |
| B7 file / academy checks | Fixed (part 2) |
| B8 Excel import | Fixed (part 3) |
| B9 logout CSRF / Origin | Fixed (part 1) |
| B10 assistants see admins / audit | Fixed (part 2) |
| B11 admin audit | Fixed (parts 1–3) |

Still open, by design or for later:
- Rate limits live in process memory (one backend process today). Plug a Redis store into `RateLimitStore` before running more than one process (SEC-2).
- Bunny Stream signing needs `BUNNY_STREAM_TOKEN_KEY` and the library's token authentication turned on. That needs a Bunny account, which is not set up (no paid services yet). Until then, embeds are unsigned and protected only by the moving watermark and login.
- The CSP allows inline scripts (SEC-15). The PDF active-content check is a heuristic (SEC-12).

## 4. Rules for every later phase
1. **Authorization**: every new route gets an IDOR test (another student, an assistant, anonymous). `test_security_p2`'s OpenAPI sweep fails when a new route answers an anonymous user (unless it is added to `PUBLIC_ROUTES` on purpose) or a new `/admin` route answers a student.
2. **Brute force**: any new login (the parent login in particular) uses the same per-identifier, per-IP and per-pair limits, the account lockout and audit entries as `/auth/login`. (R4: the parent login locks per IP, per phone and per student code; see «R4 part 1» below.)
3. **Uploads**: only through `files.save_upload` / `storage_r2.sanitize_upload` with a purpose; files are private and served by short signed URLs.
4. **Video**: never return a raw recording URL. Use `services/video.playback` plus the watermark.
5. **Exams**: correct answers only after submit; one attempt for challenges; practice exams visible to their owner only.
6. **Excel**: save every workbook through `excel_safe.save_workbook`; validate every imported row and cap sizes before parsing.
7. **Audit**: an admin action with business meaning (points edits, attendance overrides, subscription changes) writes its own `record_audit` entry. The middleware is only a fallback.
8. **Requests**: one aggregated endpoint per main screen; no query per row (add a query-count test); page every list that grows; polling only on live screens.
9. **Rate limits**: new routes inherit the per-method policy. A new exam-event, upload or export route must match `_EXAM_RE`, `_UPLOAD_RE` or `_EXPORT_RE` in `core/rate_limit.py`, or it only gets the general write/read limit.
10. **Dependencies**: run `pip-audit` and `npm audit` before each phase commit; fix high and critical findings.

## 5. Later phases (how each one kept §4)

### P1 part 1 — groups and points (backend)
- New admin routes (`/admin/groups/board`, `/{id}/standings`, `/{id}/points/{student}`, `/{id}/promote`,
  `/{id}/members/{student}/move`) need an admin or assistant. The OpenAPI sweep covers them, and
  `test_groups_p1` checks that students get 403.
- A student's leaderboard comes only from their own membership; no request parameter picks a group. A test
  checks that another group's students and points never appear.
- Every points edit is audited (`points.set`, from → to), and so are promote and move. Points stay manual:
  the P0.5 test now puts the student in a group and checks their points stay at 0 after a lesson, a live
  join and an exam.
- Queries: the groups board takes 9 statements and the standings 12, whatever the number of groups or
  members (query-count test). Student home went from 19 to 22 statements for the whole points card.

### P1 part 2 — groups screen and admin rail
- No new routes. The screen uses part 1's endpoints. A points edit answers with the new standings, so nothing is
  refetched. Polling is off (§4 rule 8: these aren't live screens).
- `PATCH /admin/groups/{id}` now changes only the fields it is sent (was: missing fields were blanked).
- Student codes: generation skips taken numbers instead of failing with a 500 (`test_students`).

### P1 part 3 — student home
- No new routes. `/me/dashboard` adds the student's own course id/title and their solved/total mocks to the points
  card (one query, only for Advanced). The group still comes only from the student's own membership.
- The shell's notification dot reads the cached dashboard and never fetches, so other pages make no extra request.

### P1 part 4 — add student, student profile
- `GET /admin/students/{id}/overview` is admin/assistant only (`require_admin`, tested: student 403, assistant 200,
  unknown id 404) and scoped to the academy through `get_student_or_404`. Query count capped in a test.
- New contact fields are length-capped in the schema (422 past the limit) and stored as plain text; React escapes them.
- WhatsApp is only ever a `wa.me` link the admin opens; the message is URL-encoded; nothing is sent by the server.
- The generated password is shown once (create / reset) and never stored in the page after it is closed.
- Audits before the commit: pip-audit "No known vulnerabilities found", npm audit 0.

### P2 — question bank
- Every `/admin/bank` route uses `require_admin` (admin + assistant per SPEC §12) and the academy scope; tested:
  student 403 on each route, assistant allowed.
- Lessons are checked to belong to the academy and to a Basics course before a question is saved or moved.
- Image ids must be this academy's `question_image` files (`require_file`); other purposes, unknown ids and
  duplicates are refused, and the bulk request is all-or-nothing (no half-added questions).
- Excel import reuses the students import's checks (2 MB, zip container check, column and cell caps, 1000 rows); the
  commit re-validates every row rather than trusting the preview.
- Deleting an unused question queues its images for deletion through the same database triggers as other files;
  used ones are archived. Trigger names were shortened to stay under Postgres's 63-character limit (the long name
  had been cut silently, so the round-trip test checks the exact names).
- Text from the bank is rendered by React (escaped); images are short-lived signed URLs.
- Audits: pip-audit "No known vulnerabilities found", npm audit 0.

### P3 part 1 — Basics builder
- `POST /admin/exams/basic`, `PUT /admin/exams/{id}/blueprint`, `POST /admin/exams/{id}/questions/{qid}/replace`
  use `require_admin` (tested: student 403, assistant allowed); course, group and every lesson are checked against
  the academy; the blueprint is validated (sum 100, unique lessons, 1–100 questions, ≤ 40 lessons).
- Changing questions is refused once any attempt exists (`EXAM_LOCKED`), like the other question edits.
- Cleanup job: table and column names come from `pg_constraint` through `quote_ident`; the file id is a bound
  parameter. A shared file is never deleted while referenced (tested with an exam delete then a bank delete).

### P3 part 3 — exam screen
- Reference sheet: set only by the primary admin (`PUT /admin/settings`), must be an uploaded `question_image` of
  the same academy (`FILE_WRONG_PURPOSE` / 404 tested). Students get it signed only inside a running attempt, for
  the attempt's lifetime, in the same batch as the question images (no extra query, tested); finished attempts
  return neither questions nor the sheet (tested).
- Flags and strike-outs never leave the browser; choices still carry no correctness (tested again).

### P3 part 4 — results report
- `GET /me/attempts/{id}/report`: own attempts only (someone else's id → 404, tested); `409 REPORT_NOT_READY` until
  the attempt is graded, so correct answers and explanations never reach a running attempt (tested).
- `GET /admin/attempts/{id}/report`: `require_admin` (student → 403, tested), attempt must belong to the academy.
- Question and explanation images signed for 1 hour in one batch; the query count does not grow with the number
  of questions (tested 2 vs 12).
- **Open advisory, not reachable:** GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940 (published after P3 part 3) in Pillow
  13.0.0, the newest release, with no fixed version yet: `ImageMath` integer divide / modulo crash on a crafted
  signed 32-bit TIFF. We never call `ImageMath`, uploads are typed by their bytes (TIFF refused), and
  `Image.open(..., formats=[fmt])` now runs only the declared PNG / JPEG / WEBP decoder (TIFF upload tested).
  `pip-audit` lists it until Pillow ships a fix; upgrade then.


### P3 part 5 — «أخطائي»
- `GET /me/mistakes` and `POST /me/mistakes/practice` use `require_student` (admin → 403, tested) and only read the
  caller's own rows, joined to the academy's non-archived bank questions.
- A review quiz is visible to its owner only: another student gets 404 on its detail, start and report (tested),
  and the admin exam screens return 404 for it (tested). It inherits the subscription check of every exam.
- `POST /me/mistakes/practice`: body validated (1–40 unique lessons, 1–50 questions), rate limited to 20 an hour
  per student (each call writes an exam and its questions); nothing is created when she has no open mistakes
  (`409 PRACTICE_EMPTY`, tested).
- Correct answers reach the page only for questions she already finished in a graded attempt; the quiz itself is
  served by the normal runner, whose choices carry no correctness.
- Query count does not grow with the number of mistakes (tested 2 vs 12); images signed for 1 hour in one batch.

### P4 part 1 — mock exams
- `POST /admin/exams/mock`, `PUT /admin/exams/{id}/lessons`, `POST /admin/exams/{id}/save-to-bank` use
  `require_admin` (student → 403, assistant allowed, tested); course, group and every lesson are checked against
  the academy and the track's Basics lessons; ranges are validated (1–100 rows, inside the exam).
- New settings (`est_mock_minutes`, `scaled_base`, `scaled_per_correct`) are bounded and only the primary admin can
  change them (assistant → 403, tested).
- PDFs are rendered to images in the admin's browser (pdf.js); the server still accepts only sniffed PNG / JPEG /
  WebP images, re-encoded, so no PDF reaches the server. `pdfjs-dist` added: npm audit 0.
- Bank copies share the mock's image files; the cleanup job keeps a file while anything references it.

### P4 part 2 — «تحليلاتي»
- `GET /me/analytics` uses `require_student` (anonymous → 401, admin → 403, tested). Every number comes from the
  caller's own attempts, progress, attendance and membership; exams go through the same eligibility check as the
  exam list, so a student never sees another group's or course's exams (tested with two students).
- Expired subscription: the page opens with empty data (no courses, exams or results), like the home screen (tested).
- One request per tab and a bounded number of queries (≤ 16, tested), independent of the number of exams.

### P5 part 1 — automatic attendance
- The roster (with student and guardian phones) stays admin-only: `require_admin` on every attendance route; a student
  gets 403 and an anonymous caller 401 (tested). Phones are only used to build wa.me links in the admin's browser.
- Absences are written by a scheduled job under its own advisory lock (`LOCK_KEYS["attendance_finalize"] = 1006`), at
  most 50 sessions per run; it only touches active sessions that have ended and are not yet closed, so a running or
  cancelled session is never marked (tested), and a second run changes nothing.
- The follow-up list is two bounded queries (a window over each student's last 2 ended sessions, and a month count),
  whatever the number of sessions.
- Nothing reaches WhatsApp by itself: every message is a wa.me link the admin opens and sends herself.

### P5 part 2 — student live page
- `GET /me/live` uses `require_student` (anonymous 401, admin 403, tested) and the same visibility rule as joining:
  active sessions of her courses, for the whole course or one of her groups; another group's or a cancelled session
  never shows (tested). Expired subscription: empty page.
- Bounded: at most 16 queries whatever the number of sessions (tested with 15); past sessions are capped at 10.
- Recording links are the API's access-checked redirect (`/me/live-sessions/{id}/recording`, audited), never the
  stored URL. The page makes one request on open and none while it stays open.

### P5 part 3 — lessons page
- `quiz_exam_id` comes from the same eligibility check as the exam list (published, her course / group, subscription
  ok) and only names an exam that is open now; the exam page still checks access itself.
- The watermark stays on top of the embedded player (pointer-events none) and shows the student code and name from
  `/auth/me`; the player still never receives the stored recording link (embed URL or access-checked redirect).
- The hard-coded brand fallback on the old player bar is gone.

### P6 part 1 — parent accounts and teacher notes
- New role `parent` (migration 0021, downgrade rebuilds the enum and deletes parent users). Every `/parent` route uses
  `require_parent`: other roles get 403, and a parent with the first code gets 403 until the password is changed.
  Parents get 403 on student (`/me/*`) and admin routes (tested).
- A parent sees only linked children (`parent_links`); `child_of` answers the same 404 for a missing id and another
  family's child. Notes reach a parent only with `visible_to_parent` (the parent overview comes in part 2).
- Phone login: digits only, normalised like WhatsApp links, unique per account. The code is shown once and never
  stored in plain text; "كود جديد" and switching the portal off revoke the parent's sessions. Portal actions and notes
  are audited (`parent.portal.*`, `student.note.*`).

### P6 part 2 — parent portal screen
- `GET /parent/overview` answers only for a child in `parent_links` (same 404 for another family's child or a missing
  id, tested). It carries no admin notes, no internal teacher notes, no other student's data (the rank is a number)
  and no answers, only scores. One request of at most 45 queries (tested).
- The proxy sends a parent anywhere outside `/parent` (and `/change-password`) back to `/parent`; the backend refuses
  them on every other route anyway.

### P6 part 3 — reports screen
- `/admin/reports/group-performance|group-attendance|exam-results|subscriptions|export.*` need an admin account
  (assistants included, SPEC §12); students get 403 (tested). Group and exam ids are looked up inside the academy;
  practice quizzes (owned by a student) are never listed.
- Excel exports go through `save_workbook` (cells that look like formulas are escaped). Every report is one request
  and bounded (group performance ≤ 15 queries, tested); only the open report type loads.

### P6 part 4 — monthly parent report
- `GET /parent/report` and `/parent/report.pdf` take `child_id` and go through `child_of` (404 `CHILD_NOT_FOUND` unless
  the child is linked to this parent; tested); only notes marked "تظهر لولي الأمر" are included (tested).
- `/admin/reports/parent-reports` and `/parent-reports/{id}.pdf` need an admin account (students 403, tested; the
  admin-route walk covers them). The group's list is one request with a fixed number of queries (≤ 20, tested).
- Opening a report writes at most one audit row per parent, child and month (no growth on repeated opens).

### R4 part 1 — parent login with the child's code + the phone (replaces P6 part 1's phone + password login)
- `POST /parent/auth/login {student_code, phone}`: one answer for every failure (401 `PARENT_LOGIN_FAILED`, the same
  message whether the code exists or not, the phone is wrong, there is no guardian phone, or the switch is off), and
  never faster than 250 ms (tested). There is no secret in this login, so the locks are the guard: 5 failures per IP,
  per phone and per student code lock that key for 15 minutes (429, tested for each), plus 20 tries a minute per IP.
  Every attempt is audited with the phone's last 3 digits only (tested).
- Parent sessions use their own cookies (`parent_access_token`, `parent_refresh_token` on `/api/v1/parent/auth`),
  7 days, CSRF double-submit like the rest. `get_current_user` refuses a parent token (401) and `require_parent` reads
  only the parent cookie, so a parent reaches `/parent/*` only and students/admins never reach it (tested). The shared
  login no longer accepts parents, and `/auth/refresh` ends sessions left from the old parent login (tested).
- A child is visible only with a link + the portal switch on + the child active + the guardian phone equal to the
  parent's phone, checked on every request: switching off or changing the phone closes it at once (tested); a phone
  change also removes the links of the other phone (tested). «+ ابن تاني» follows the same rule, is locked after 5
  mismatches and audited (tested). Unknown and other families' children answer the same 404 (tested).
- The parent sees no phone numbers, no addresses, no admin notes and only notes marked «تظهر لولي الأمر» (unchanged
  from P6, tested). The switch (`PUT /admin/students/{id}/parent-portal`) is audited (`parent.portal.on|off`).
- The new public routes are `/parent/auth/login|refresh|logout`; the admin-route walk lists them (`test_security_p2`).

### R4 part 2 — parent screens
- The route guard reads only `parent_access_token` for `/parent/*` and only `access_token` elsewhere; a request
  refreshes in its own session and an ended parent session goes to `/parent/login` (`lib/session-scope.ts`, unit
  tested). Tokens stay in HttpOnly cookies; nothing is kept in localStorage.
- The login page shows only the backend's one message (or the lock), so the page itself can't tell a known code from
  an unknown one. The add-child sheet's answers come from the backend too.
- WhatsApp buttons (help, renewal, the admin's portal link) open wa.me with a ready message; nothing is sent.

### R6 — page-by-page pass
- Per-student reopen (`GET /admin/exams/{id}/late`, `POST /admin/exams/{id}/reopen`): admin only (a student gets
  403, an unknown exam 404; tested), only for a student who is really late on that exam (`STUDENT_NOT_LATE` otherwise), one open
  try per student (a partial unique index; a double click gets `ATTEMPT_ALREADY_OPEN`), audited as
  `exam.attempt.reopen` with the reason. A reopened try awards no points.
- Quick add (`/admin/students`, paste or one by one) is admin only and checks every row before adding any.
- The new aggregated screens keep one request each and a flat query count as rows grow (students folders, student
  file, group file, announcements list, live list; tests in `test_students_folders_r6.py`, `test_group_file_r6.py`,
  `test_announcements.py`, `test_query_counts.py`).

### R7 — clean-up
- Less surface: the admin course routes no screen used (list, create, rename, delete preview, delete with cascade,
  students list) are gone; stage courses are made only by `services/stages.stage_course`. `lessons.is_preview` is no
  longer accepted or returned. Unused helpers, hooks, components, CSS tokens and 14 packages (12 npm, `nh3`,
  `pytest-asyncio`) were removed (DECISIONS R7-1, R7-3).
- Audits: `npm audit` 0 vulnerabilities. `pip-audit`: one advisory, Pillow 13.0.0 CVE-2026-137940 (`ImageMath`
  integer divide overflow from a crafted mode-`I` TIFF), no fixed release yet. Not reachable: the app never calls
  `ImageMath`, and `storage_r2._reencode_image` opens an upload with only its declared decoder (JPEG, PNG or WebP),
  so a TIFF is never parsed. Re-run `pip-audit` when Pillow ships a fix.
- Ruff correctness rules (`F`, `E9`) are clean. Nothing in the database was dropped or changed; the tables and
  columns no longer read are listed in QUESTIONS 11.
