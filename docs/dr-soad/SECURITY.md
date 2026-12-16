# Security — Dr. Soad Hassan Platform

Status: **draft (P-SEC in progress)**. This file lists what the platform does to stay safe, what was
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
