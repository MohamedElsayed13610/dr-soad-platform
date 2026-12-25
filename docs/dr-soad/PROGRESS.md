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
| P-SEC | done — 5 parts; backend 279 passed (batches), unit 16/16, lint + build green; audits clean (`SECURITY.md`) | `f01d441` `ef44a23` `0c6c5e3` `310bfcc` `c669801` |
| P1 Tracks / groups / points / students | done — 4 parts; backend 303 passed (5 batches), unit 29/29, lint + build green; pip-audit + npm audit clean | `2652a11` `bcccd1e` `f78c4f6` + part 4 |
| P2 Question bank | done | |
| P3 Exams: builder, exam screen, results, أخطائي | done — 5 parts; backend 345 passed (5 batches), unit 50/50, lint + build green; npm audit 0, pip-audit only the open Pillow advisory (no fix yet, not reachable) | `96012df` `b10e0a1` `4cc7e8c` `37f6924` `e5a0ec3` |
| P4 Mocks, scaled score, تحليلاتي | done — 2 parts; backend 355 passed (5 batches), unit 59/59, lint + build green; npm audit 0 | `dc52644`, `087e575` |
| P5 Attendance, student live, lessons | done — 3 parts | `813c570`, `01d0f08` + part 3 |
| P6 Parent portal, notes, reports | done — 4 parts; backend 376 passed (5 batches), unit 79/79, lint + build green | `7ab0383` `1a17c63` `d57077e` + part 4 |
| P7 | on hold — waiting for the user's review | |
| P-F1 Foundation (design-final PROMPT, phase 1) | coded, waiting for the owner's OK — 1.1 no 500s, 1.2 audit, 1.3 the 14 rules; backend 507 passed (54 files in 4 batches), unit 144/144, lint + types + build green; audit after: 0 code problems (`AUDIT-F1.md`) | `68c4052` `91af990` `469e250` `8283b40` `45a6de9` `335e911` + docs |
| R1 Structure (stages, no courses on screen) | done — 2 parts; backend 391 passed (5 batches), unit 83/83, lint + build green | R1 (1/2), R1 (2/2) |
| R2 Lessons and the in-page player | done — 2 parts; backend 434 passed (5 batches), ruff clean (9 old findings), unit 98/98, lint + build green, preview checked | `749e384`, `eceafa6` |
| R3 Automatic points | done — 2 parts; backend 452 passed (5 batches + R3 file, touched files re-run), ruff clean (9 old findings), unit 103/103, lint + build green, preview checked; pushed after the user's approval | `bc1cc11`, `9c17a17` |
| R4 Parent portal (code + phone) | done — 2 parts; backend 464 passed (all 45 files in 6 batches; parent files re-run after part 2), ruff clean (9 old findings), unit 107/107, lint + build green, preview checked | R4 (1/2), R4 (2/2) |
| R5 Design system v2 | done — backend 472 passed (all 46 files in 5 batches, after part 3), ruff clean (9 old findings), unit 119/119, lint + build green, preview checked (motion, charts, reduced motion) | R5 (1/3), R5 (2/3), R5 (3/3) |
| R6 Page-by-page pass | done — 8 parts; backend 486 passed (49 files in 5 batches), ruff clean (9 old findings), unit 140/140, lint + build green, every screen previewed at 1280 / 390 / 360, Playwright green (screens + exam runner) | R6 (1/n) … R6 (8/8) |
| R7 Cleanup | done — 3 parts; backend 482 passed (49 files in 5 batches), ruff `F,E9` clean, unit 141/141, lint + build green, Playwright screens + exam runner + the click-through green; tables listed in QUESTIONS 11, nothing dropped | R7 (1/3), R7 (2/3), R7 (3/3) |
| Owner answers | done: Q12 Basics quizzes are practice with no points for an Advanced student (DECISIONS Q-1); 6 checked, course 1 stays; 7–9/11 migration 0027 after a checked backup, applied to the preview data (DECISIONS Q-2); backend 485, unit 142, lint + build green | Q (1/2), Q (2/2) |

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
- [x] 4/5 fewer requests (N+1: /me/dashboard, /admin/groups, attendance, admin dashboard; branding Cache-Control/ETag; pagination; indexes; TanStack defaults, polling only on live pages + paused when hidden; Next CSP/HSTS headers)
- [x] 5/5 pip-audit + npm audit, SECURITY.md final, after numbers, full checks → push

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
- 4/5 DONE (commit `P-SEC (4/5)`; paused 2026-12-16 at the owner's request, resumed the same day): one auth query
  per request, N+1 fixes (groups 15 → 5 SQL, attendance 14 → 9, admin dashboard 18 → 11, student home 23 → 19,
  every student page −1), branding ETag/304, query defaults (60 s fresh, no focus refetch, no 4xx retry, polling
  only on the live page and roster, paused when hidden), page CSP/HSTS/headers, index and pagination check.
  SECURITY.md part 4 has requests per screen and the before/after SQL + latency table (median of 3 alternating
  clean runs). Backend 279 passed (5 small batches), unit 16/16, lint clean, build OK. Decisions SEC-15…SEC-21.
- 5/5 DONE (commit `P-SEC (5/5)`): pip-audit clean (Pillow 13.0.0, pytest 9.2.0), npm audit 0 (Next 16.5.2, zod 4.6.7,
  audit fix), secret scan clean, `backend/Dockerfile.test`, test-isolation fix (dispose the app engine per test).
  Backend 279 passed on the rebuilt image (5 batches), unit 16/16, lint clean, build OK. SECURITY.md is final for
  P-SEC: findings table with where each was fixed, open items, and §4 rules for every later phase.
- **P-SEC COMPLETE.** Next: P1 (SPEC §14). Read the SPEC phase and its design files first; keep SECURITY.md §4.

## P1 plan (SPEC §3, §4, §13; designs Admin-Groups, Student-Home, Admin-AddStudent, Admin-Student)
Already done earlier: course track/stage enums (0012), automatic points removed (0010).
- [x] 1/4 backend groups + points (backend 291 passed): migration 0013 (`student_groups.course_id` + `schedule_text`, `group_points`,
  `group_points_snapshots`, `academy_settings.sticker_thresholds`, one group per student); groups board endpoint
  (lanes: stage, progress, count, attendance %, average), standings (members by points, score, trend), manual
  points edit (audited), promote to the advanced course of the same track, move a student with their points;
  `/me/dashboard` points card + stickers + group leaderboard; sticker thresholds in settings; IDOR + query tests.
- [x] 2/4 admin groups page (lanes, side panel, pencil edit, promote / move) + the design's admin rail; group settings
  page edits course/schedule and deletes. Fixed on the way: CSS layer bug hiding text/border colour classes app-wide
  (P1-16), dark-mode status colours, student-code collision 500 (P1-18), group PATCH wiping fields (P1-19).
  Checked in a browser (local preview below): light, dark, phone, pencil edit, move with points, promote, no-course error.
- [x] 3/4 student home per design Student-Home (hero + stage path, points card + Miss Soad stickers, group board with
  medals / trend / (إنت), next quiz/mock, results, continue card) and the student dock shell; `/me/dashboard` points
  card gained course_id/title + mocks solved. Checked in a browser: light, dark, 390 px (fixed a phone overflow).
- [x] 4/4 add-student page (Admin-AddStudent: 4 sections, ID card preview, code + temp password after saving, wa.me
  buttons for the student and the guardian, `?group=` preset from the groups panel) and the admin student profile
  (Admin-Student: hero with contacts + guardian WhatsApp + PDF report, KPIs, scores per stage, attendance squares,
  internal note, course access, exam history) from one new request `/admin/students/{id}/overview`. Migration 0014
  (student phone, school, guardian name/relation). `lib/whatsapp.ts` (SPEC §11). Checked in a browser: 1440 / 390 px,
  light and dark, save → WhatsApp link, password reset dialog.
- **P1 COMPLETE.** Next: P2 (question bank + 3 ways to add questions, design files for the bank). Lesson levels on the
  profile wait for P3 topics; parent portal / shared notes for P6; mock scaled scores for P4.

## Local preview (for checking screens; dev data only)
- DB `drsoad_preview` on `drsoad-postgres`; backend container `drsoad-preview-backend` on :8002 (`drsoad-backend`
  image, `./backend` mounted, migrates + `seed_dev` on start). Sample groups/students: scratchpad `seed_preview.py`.
- Frontend: `BACKEND_INTERNAL_URL=http://localhost:8002 npx next dev -p 3002` (don't set `NEXT_PUBLIC_API_URL` from
  Git Bash: it rewrites `/api/v1` into a Windows path). Screens: `node e2e/.artifacts/preview-*.mjs` (ignored folder).
- File storage for the preview: MinIO container `drsoad-preview-minio` (:9010, the dev compose credentials), the
  backend gets the `R2_*` dev settings from `docker-compose.dev.yml` with `R2_ENDPOINT_URL=http://drsoad-preview-minio:9000`.
- Remove when done: `docker rm -f drsoad-preview-backend drsoad-preview-minio` and `dropdb drsoad_preview`.

## P2 plan (SPEC §5; design Admin-Bank)
- [x] 1/2 backend: migration 0015 (`bank_questions`, `bank_choices`, `exam_questions.bank_question_id`, file
  delete-queue triggers), lessons with counts per track, list + filters, create / patch / delete (archive when
  used), images + answer key in one request, Excel template / preview / commit; 13 tests (rules, filters, archive,
  bulk errors, Excel rows, permissions, query count, migration round trip).
- [x] 2/2 bank screen: track switch + lessons rail with counts, filter chips, question cards (image or text,
  difficulty / type / source chips, answer, usage), new / edit dialog (paste an image with Ctrl+V), bulk panel
  (drop or paste images, live key preview), Excel import dialog; admin rail item "بنك الأسئلة". Opening the bank
  = 2 requests (lessons + questions). Checked in a browser at 1440 / 390 px, light and dark: add, edit the answer
  only, delete, filters, track switch, key preview states, template download. Image upload can't finish in the local
  preview (no S3 endpoint there: `/admin/files` answers 500 "Invalid endpoint"); the image flows are covered by the
  backend tests with the in-memory S3.
- **P2 COMPLETE.** Gates: backend 316 passed (29 files, 5 batches), lint / tsc clean, unit 32/32, build green,
  pip-audit and npm audit clean. Next: P3 (exam builder from the bank + exam screen).

## P3 plan (SPEC §6.1, §6.3, §6.4, §7; designs Admin-Builder, Exam, Result, Student-Mistakes)
- [x] 1/4 builder backend: migration 0016 (`exams.kind`, `exams.blueprint`, `exam_questions.lesson_id`,
  `explanation_text`, `explanation_image_file_id` + trigger), `POST /admin/exams/basic` (largest remainder, random
  draw, group freshness, difficulty split, copy with lesson + explanation), `PUT /{id}/blueprint` (redraw),
  `POST /{id}/questions/{qid}/replace`; bank lessons now carry counts per difficulty; exam detail signs all images
  in one query; cleanup job keeps shared files. 12 tests.
- [x] 2/4 builder screen: `/admin/exams/new` (step 1) and `/admin/exams/{id}/build?step=1|2|3` (percentages with live
  counts and bank shortage warning, difficulty switch, dark summary; preview by lesson with «بدّل»; schedule &
  publish). Checked in a browser: shortage disables the draw, draw → 15 questions, swap refused when the lesson has
  no spare question and done when it has, publish, back to step 1 → redraw; 1440 / 390 px, light and dark.
  Unit 36/36 (builder math matches the server).
- [x] 3/4 exam screen (design Exam): full-window paper, header (البيزكس · كويز + title, القوانين, timer, سلّم),
  question pill + "حلّيت X · فاضل Y", "راجعه بعدين", strike-out per choice, beads with flag dots, keys A–D / arrows.
  Reference sheet in settings (migration 0017) and on the attempt payload. Server timer, autosave and violation
  lock unchanged. 5 backend tests (+ round trip), unit 39/39. Browser: answer / strike / flag / keyboard / sheet /
  refresh / new tab keep state, submit → result and marks cleared; 1440 / 390 px, light and dark.
- [x] 4/5 results report (design Result): `GET /me/attempts/{id}/report` and `GET /admin/attempts/{id}/report`
  (graded attempts only; lessons from `exam_questions.lesson_id`, topic for hand-made questions; scaled score for
  mocks; exam average; mistakes count). Screen in the SPEC's order: hero (ring, grade, earned badges, big number,
  chips, photo + sticker, share), insights, «أخطائي» banner, donut / radar / score card, best and worst bars,
  performance summary, lessons to improve, all lesson tiles with one cell per question, answer review with
  explanation. Submit now lands on the report; exam page and admin attempt dialog link to it. 4 backend tests
  (+ TIFF upload check), unit 44/44. Browser: 1440 / 390 px, light and dark, share, admin view; no errors.
- [x] 5/5 أخطائي (design Student-Mistakes): migration 0018 (`student_mistakes`, `exams.owner_user_id`); grading
  (submit and auto-submit) adds wrong / skipped bank questions of basic and mock exams and reopens missed ones;
  review quizzes (`POST /me/mistakes/practice`) are practice exams owned by the student, 2 right in a row close a
  question; `GET /me/mistakes` (counters, lessons, cards). Practice quizzes are private and left out of every list,
  score, report and dashboard (`services/exam_scope.py`), and leaving the tab is not counted in them. Page
  `/mistakes` + dock item; the review report links back. 8 backend tests (+ round trip), unit 50/50. Browser:
  dock → page → pick lesson / count → quiz → report → back with streak 1; 1440 / 390 px, light and dark; no errors.

## P4 plan (SPEC §6.2, §13 تحليلاتي; design Analytics)
- [x] 1/2 mock exams: migration 0019 (`est_mock_minutes`, `scaled_base`, `scaled_per_correct` in settings);
  `POST /admin/exams/mock` (template est1_math = 50, EST Advanced course), `PUT /admin/exams/{id}/lessons` (ranges),
  `POST /admin/exams/{id}/save-to-bank`; 50-question rule on upload and publish; report reads the scale from
  settings. Screens: `/admin/exams/new-mock`, `/admin/exams/{id}/mock` (images or PDF pages, key, lessons, bank,
  then the builder's schedule step), "الموك والسكور" in settings. 6 backend tests (+ round trip), unit 55/55.
  Browser: 48 images + 2-page PDF → 50, key, ranges, bank (45 saved, 5 untagged), publish; 1440 / 390, light and dark.
- [x] 2/2 «تحليلاتي» (design Analytics): `GET /me/analytics?stage=` (one request per tab, the current stage by
  default, the other tab cached after it); KPIs, trend chart, sections / my mocks, lesson map, top / low 3, weekly
  activity; dock item "تحليلاتي". 4 backend tests (both stages, scaled from settings, isolation, roles, ≤ 16 queries),
  unit 59/59. Browser: basics student and a promoted student (advanced default, finished basics tab), 1440 / 390,
  light and dark. Admin student profile: "متوسط الموك" and mock rows now show scaled scores (closes P1-27's note).

## P5 plan (SPEC §10, §11, §13; designs Admin-Attendance, Student-Live, Student-Lessons)
- [x] 1/3 automatic attendance: migration 0020 (late after 15 min, join opens 10 min before); job every 5 min marks
  who never joined as غايب when a session ends (replaces the admin approve step); "محتاجين متابعة" (2 absences in a
  row, 4+ lates this month); roster polls every 15 s. Admin screen per the design: session pills, live header with
  counts, roster (joined at, +minutes late, status, pencil), rules card with the threshold, WhatsApp card with the
  ready guardian message, follow-up list. 5 new backend tests + updated live-session tests; unit 63/63.
  Browser (preview): live session 1440 / 390 light, ended session dark; the job closed 5 sessions on startup.
- [x] 2/3 student live page (design Student-Live): `GET /me/live` in one request (no polling; the page's clock moves
  countdown → «ادخل الحصة» → live); next session with countdown and glowing join button, late cut-off time, week strip
  from today (sessions + exams), «حضوري» donut, last 10 sessions with status and recording. 4 backend tests (content,
  far next session, roles + expired, ≤ 16 queries), unit 67/67. Browser (preview): live + already joined (light,
  390 px), join open with ticking countdown (dark).
- [x] 3/3 lessons page (design Student-Lessons): progress header with time left, course outline (done / watching /
  number), player with the moving watermark, "خلّصت الدرس", «كويز الدرس» (`quiz_exam_id`: newest open basic quiz
  on that lesson), material cards, previous / next. 1 backend test, unit 69/69. Browser (preview): 1440 light and
  dark, 390 px; finishing a lesson updates the header. WhatsApp: SPEC §11 buttons are done except reports and the
  parent invite, which need P6 (DECISIONS P5-16).
- Leftover for a later pass: the landing page, login and `components/brand.tsx` fallback still contain the teacher's
  name as fixed text (marketing copy from the design); the home hero says "د. سعاد بتقولك".

## P6 plan (SPEC §12, §13; designs Parent-Portal, Admin-Student, Admin-AddStudent, Admin-Reports)
- [x] Assistant permissions: already complete since P1/P2 (DECISIONS P6-7).
- [x] 1/3 parent accounts + teacher notes: migration 0021 (`parent` role, `parent_profiles`, `parent_links`,
  `student_notes`); phone login; first code must be changed; one account per number (siblings linked); add-student
  toggle + portal invite on WhatsApp; profile portal status/panel (turn on, new code, turn off); notes list with
  "تظهر لولي الأمر"; proxy/login route parents to `/parent` (a simple children list until part 2). 5 backend tests
  (370 total), unit 70/70. Browser (preview): add-student with portal, profile notes + panel, parent phone login →
  change password → `/parent` at 390 px.
- [x] 2/3 parent portal (design Parent-Portal, mobile first): `GET /parent/overview` in one request; child switcher,
  stage journey, absence alert, month attendance ring, average + rank, last exams, strong / needs-review lessons,
  newest shared note, subscription + renew on WhatsApp; tabs الحضور / الدرجات reuse the same data (0 requests).
  1 backend test (scoping, shared notes only, ≤ 45 queries), unit 74/74. Browser (preview): two siblings on one
  number, 390 light / dark, 1440; no console errors.
- [x] 3/4 reports screen (design Admin-Reports): أداء الجروب (average per quiz chart, weakest lessons, students
  table), الحضور والغياب grid, نتايج امتحان, الاشتراكات with renewal reminders on WhatsApp; Excel / PDF of the open
  report. 3 backend tests (374 total), unit 77/77. Browser (preview): each type at 1440, dark, 390; Excel and PDF
  downloads (PDF checked: Arabic shaped, RTL columns).
- [x] 4/4 monthly parent report: report type تقرير ولي الأمر (preview of each student's month + one WhatsApp button
  per guardian with the summary and portal link, اتفتح / لسه), monthly PDF for admin and parent, portal tab
  التقارير + home card. 2 backend tests (376 total), unit 79/79. Browser (preview): admin 1440 / 390, parent 390
  light / dark; parent opens December → admin shows اتفتح; PDFs and Excel download; no console errors.

**P6 COMPLETE.** P7 is on hold until the user has reviewed P0–P6 (user's instruction, 2026-12-22); changes from that
review (for example a different parent login method) come first.

## Phase R (brief: `PHASE-R.md`; decisions: SPEC §16; designs: `design/v2/`)
P7 stays on hold. P6 parts 3–4 (reports, monthly report, portal التقارير tab) were finished after the brief was
written, so R4 only moves them behind the new parent login.
- [x] R0 setup: brief, designs v2, SPEC §16, questions
- [x] R1 structure: stage on the group, courses hidden, no direct enrolment, move students, address
  (DECISIONS R1-1…R1-10). Part 1 backend: `services/stages.py`, migration 0022 (`is_review`, `address`), promote out,
  `POST /admin/groups/move-students`, `GET /admin/groups/stages`, group-only access, exams/live by track + stage,
  Excel address, `app.cli.check_direct_enrolments` (preview: 0), tests `test_stages_r1.py` + `tests/helpers.enroll`.
  Part 2 frontend: admin الدروس (4 stage tabs), group form with track/stage, no promote / course assignment,
  "انقليهم لجروب جديد", address, stage pickers, redirects, "كورس" out of every screen; unit tests for the group
  helpers and redirects. Preview checked (`e2e/.artifacts/preview-r1.mjs`): flows work, no console errors.
- [x] R2 lessons and the in-page player (brief updated 2026-12-22: Zoom recordings streamed by the backend into our
  own player; the first build — YouTube first, Zoom links completing on first open — was redone).
  Part 1 backend (DECISIONS R2-1…R2-10): `services/zoom.py` (S2S OAuth token cache, recordings by month, MP4 pick,
  share/play-link matching, retry once), lesson ↔ recording link (meeting UUID + file id, never a URL),
  `/admin/zoom/{status,test,recordings,match}`, `GET /me/lessons/{id}/playback` (signed 6-h token bound to the
  login), `GET /storage/zoom/recording.mp4` (async, Range, caps 2/student + 40 total, `streams_active` in /health,
  «التسجيل اتمسح من Zoom» on 404), `lesson_watch` + heartbeat `POST /me/lessons/{id}/watch` (2× cap, new ground
  only, 30-s gap cap, 90 %), notebooks `GET /me/lessons` (own stage + «مراجعة»), no quiz button, migration 0023
  (copies finished `lesson_progress` as `migrated`), `app.cli.match_zoom_links`. Tests: `test_zoom_r2.py`,
  `test_lesson_watch_r2.py`. Zoom itself is not connected (QUESTIONS 2): everything runs against a fake Zoom.
  Part 2 frontend (DECISIONS R2-11…R2-15): «الدروس» notebooks (new / in progress with ribbon and «واقف عند m:ss» /
  watched; «مراجعة» section), the video-only lesson page, our own player for Zoom recordings (own controls, speeds
  0.75–2×, keyboard, resume, buffering / error / «التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.», watermark on top in full
  screen, no download / context menu / PiP, no seeking past what was watched on a first watch), heartbeat every 10 s
  + play / pause / end + keepalive on leaving, YouTube tracked through the IFrame API, the burst at the end of the
  first full watch (points from R3), admin «فيديو الدرس» field with the Zoom picker / link matching / untracked
  warning, row badges, Zoom card on الإعدادات. Unit tests `lessons.test.ts`, `lesson-video.test.ts`.
  Preview (`e2e/.artifacts/preview-r2.mjs`, `preview-r2-player.mjs`; migration 0023 ran on the preview data):
  notebooks desktop / phone dark, YouTube lesson with the API loaded, admin field, picker («Zoom مش متوصل لسه»),
  settings card; our player with a test clip served in place of the stream: controls, speed, space, full screen
  (frame with watermark and controls), heartbeats, burst. Console: only the expected 404 (unknown lesson) and 409
  (Zoom not connected). Not checked against a real Zoom account (QUESTIONS 2).
- [x] R3 automatic points (`bc1cc11`, `9c17a17`, pushed after the user's approval)
  - [x] Part 1 backend (DECISIONS R3-1…R3-9): migration 0024 (`point_events`, six «النقط» settings), `services/points.py`
    (one transaction per change, unique index), hooks in join / the teacher's marks / the scheduler's absent marks,
    the heartbeat's first full watch, submit + auto-submit (first finished attempt only), the pencil as
    `manual_adjust`; events move with the student; `/me/points/history`, `/admin/students/{id}/points/history`;
    settings validation; SPEC §4 and README rule updated. Tests `test_points_r3.py` (17).
  - [x] Part 2 screens (DECISIONS R3-10…R3-13): «النقط» tab on الإعدادات (`points-settings.tsx`), «نقطي جت منين؟» on
    the points card and the student file (`points-history.tsx`, loaded when opened), "+N" tags / seen line / prize pill
    from `lesson_points`, stamps from what each lesson paid (`paid` on the cards and the lesson page), the burst with
    "+N", the sticker crossed and the new total. Unit tests `points.test.ts`, `lessons.test.ts`. Preview: points card
    desktop + phone dark, settings tab (values, a wrong value, the example), student file list, the burst with and
    without a sticker (heartbeat answers mocked); no console errors.
- [x] R4 parent portal: login with child code + phone
  - [x] Part 1 backend (DECISIONS R4-1…R4-10): migration 0025 (`parent_portal_enabled`, on), `services/parent_auth.py`
    (`POST /parent/auth/login|refresh|logout`, `GET /parent/me`, `POST /parent/children`), own parent cookies (7 days),
    one generic 401 with a time floor, 5-failure / 15-minute locks per IP, phone and code, audit with the phone's last
    digits; parent sessions reach only `/parent/*` and the shared login and refresh refuse parents; a child is visible
    only with a link + the switch on + the same guardian phone; changing the guardian phone unlinks; the switch
    `GET/PUT /admin/students/{id}/parent-portal`; the old code / reset / disable endpoints, the forced password change
    and the add-student invite removed (existing parent rows kept, QUESTIONS 9). Phone normalisation takes Arabic
    digits and the 0 left out. Tests `test_parent_login_r4.py` (12); `test_parents_p6`, `test_reports_p6`,
    `test_security_p2` moved to the new login.
  - [x] Part 2 screens (DECISIONS R4-11…R4-16): `/parent/login` (design v2 Parent, the shake, the lock), «ولي أمر؟» on
    the landing page and the student login, the portal pages moved to `app/parent/(portal)`, the home (folder card,
    absence card from the new `month_absent`, three numbers, exams with pills, strong / review, note, subscription),
    child chips and the «+ ابن تاني» sheet (409 / 422 in the design's words), the dark tab bar; the route guard and
    `lib/api.ts` keep the two sessions apart (`lib/session-scope.ts`); the student file's switch; the add-student
    form without the invite; the frontend phone rule = the backend's. Unit tests `parent.test.ts`, `whatsapp.test.ts`.
    Preview (phone light + dark, desktop): /parent → /parent/login, a wrong try, the right one, a code on another
    number, a sibling added, already added, the tabs, logout; admin switch off / on. Console: only the expected
    401 (wrong try, after logout), 422 and 409 answers. Preview data put back afterwards.
  - Not committed yet: the commit + push of both parts waits for the owner's OK (a permission check stopped it); the
    two parts are kept apart so each is its own commit.
- [x] R5 design system v2
  - [x] Part 1 tokens + palette (DECISIONS R5-1…R5-9): v2 light and dark tokens in `globals.css` (page, lines, muted,
    panels, `--wash` behind the shells, `--sh` / `--fsh` elevation, `--obj-paper*`, `--rail*` / `--dock`, focus ring),
    the light admin rail and student dock, Lalezar + Playpen (`font-display`, `font-hand`; page titles), the eight
    pairs in `lib/object-palette.ts` (lessons and the parent card use it), migration 0026 `student_groups.color_key`
    with round-robin, the colour picker in the group form, the colour on the board / group / student file / parent
    overview. Tests `test_group_colors_r5.py` (7), `unit/object-palette.test.ts` (5). Preview: admin groups light +
    dark (rail, wash), the picker, student lessons light + dark (dock); no console errors.
  - [x] Part 2 objects (DECISIONS R5-10…R5-13): `components/objects/` — `StudentFolder`, `GroupBox` + `Shelf`,
    `LessonNotebook` (moved from `lesson/notebook-card.tsx`, now on theme tokens), `ExamPaper`, `FileHeader`; their
    rules in `lib/objects.ts` (unit tests `objects.test.ts`, 3); lane / plank / paper tokens; hover motion only where
    it hovers, focus the same, a press on touch, reduced motion keeps only the resting tilts. Backend unchanged since
    part 1. Preview on a temporary page (removed): desktop light + dark, phone 390, folder hover, box keyboard focus,
    no sideways scroll, no console errors; «الدروس» notebooks light.
  - [x] Part 3 motion + charts (DECISIONS R5-14…R5-20): page rise (`template.tsx` + `PageRise`, not on the exam
    runner), the top loading bar (`FetchBar`), object-shaped skeletons + the sweep on every `Skeleton`, sliding nav
    highlight (admin rail, student dock, tabs, two switches), card → hero growth (lesson notebook → video box; props
    ready on the other objects for R6), touch press on every hover transform, `.ds-lift` / `.ds-press` gated.
    Charts: ticks in quarters, `--chart-line`, the group's average dashed (backend `group_avg` on trend points, test
    `test_trend_points_carry_the_group_average`), labels kept off the lines, hidden tables on the donut, radar and
    grades bars. Unit `motion.test.ts` (3) + chart helpers in `analytics.test.ts`. Preview (`preview-r5-motion.mjs`,
    `preview-r5-chart.mjs`): skeletons + bar while «الدروس» loads, the page rise, dock / rail / tab highlights slide
    (FLIP from the old item), the notebook grows into the video box, reduced motion: nothing scripted and the rise
    1 ms; chart with synthetic numbers (in the browser only) at 1280 light and 390 dark. Only console error: the
    preview's plain-http file store blocked by the production `img-src https:` (expected locally).
- [x] R6 page-by-page pass (desktop and phone)
  - [x] Part 1 student exams (DECISIONS R6-1…R6-6): the list (three tabs + counts in `?tab=`, `ExamPaper` cards,
    empty text per tab, WhatsApp ask on a late paper; backend `kind` on cards), the pre-start paper (checklist, one
    button, a handed-in exam goes to its report), the one-page report in the design's order (backend: time used,
    group rank / size / average, question difficulty; test `test_report_hero_time_rank_group_average_and_difficulty`),
    a paper grows into the page it opens, `.ds-grow` bars. SPEC §6.4 updated. Unit `student-exams.test.ts` (4),
    `report.test.ts` (rewritten, 4). Preview (`preview-r6-exams.mjs`, `preview-r6-runner.mjs`): tabs and URLs,
    pre-start at 1280 and 360 dark, a mock report at 1280 and a quiz report at 390 dark, the runner at 360 light
    and dark (mocked attempt): no sideways scroll anywhere, smallest tap target 40 px; console errors only the
    script's own 423 and the preview's http images.
  - [x] Part 2 student pages + phone rules (DECISIONS R6-7…R6-12): phone dock with «المزيد», home «كمّل» → next lesson
    (backend `next_lesson` on `/me/dashboard`, test `test_continue_points_to_the_first_unfinished_lesson_of_her_stage`),
    `CoursesCard` gone, blocked home in Egyptian + WhatsApp ask, notifications as buttons with unread style, her own file
    (`GET /me/profile`, test `test_my_profile_is_her_own_file`), live / mistakes / analytics heads and copy, global phone
    rules (12 px floor, 16 px fields, bottom-sheet dialogs, thin scrollbars, 44 px targets). Unit `student-home.test.ts`
    (+1). Preview (`preview-r6-student.mjs`, `preview-r6-notifications.mjs`): dock at 390 (four + «المزيد», Escape,
    highlight on «المزيد» on أخطائي) and seven at 1280; every student page at 360 dark and the runner with 50 questions
    + the reference sheet (bottom sheet): no sideways scroll, no text under 12 px, no visible target under 40 px;
    notifications with two real rows (tap marks one read); no console errors.
  - [x] Part 3 admin home, students folders, quick add, student file (DECISIONS R6-13…R6-17): `/admin/dashboard` gains
    today / open exams / groups / needs / latest results (test `test_admin_home_today_open_exams_needs_and_latest_results`);
    student rows carry the folder facts, phone search, `no_group`; `POST /admin/students/quick` with `dry_run`; the
    overview's `file` block and richer exam rows (tests in `test_students_folders_r6.py`: folder facts, quick add, admin
    only, the file blocks). Frontend: home, folders / table with picking, quick add (three tabs, undo, wa.me), the
    student file; Excel import is a tab. Unit `admin-home.test.ts` (4), `student-folders.test.ts` (3), `quick-add.test.ts`
    (2), `student-file.test.ts` (3), `objects.test.ts` (+1); the old score-bar test went with its helper. Preview
    (`preview-r6-admin.mjs`, `preview-r6-students.mjs`): `/admin`, `/admin/students`, the quick add, two student files
    at 1280 light / dark, 390 and 360 dark: no sideways scroll, no text under 12 px, no console errors; the quick add
    by keyboard, a duplicate number caught, the sample list's statuses, undo. Targets under 40 px left: the shell's
    theme switch (all admin pages) and the old exam page (its redesign is the exams part).
  - [x] Part 4 groups shelves + group file (DECISIONS R6-18…R6-21): `GET /admin/groups/{id}/file` (tests in
    `test_group_file_r6.py`: ranked members with average / attendance / lessons, the exams' solved / mean / top /
    lowest, the last 12 sessions, the lesson averages, a flat query count, the empty group, admin only). Frontend:
    shelves of boxes, the group file (hero + note, six numbers, leaderboard with +10, «محتاجين منك دلوقتي», trend
    against the top score, sessions, lesson matrix, exams table as cards on phones) and its dialogs (move, remove,
    whole grade, edit, delete); the side panel and lane card are deleted. Unit `group-file.test.ts` (3). Preview
    (`preview-r6-admin.mjs`, `preview-r6-groups.mjs`): `/admin/groups` and three group files (full, empty, no stage)
    at 1280 light / dark, 390 and 360 dark: no sideways scroll, no text under 12 px, no console errors; a box opens
    its file, +10 moves the points, the move dialog lists the other groups. Backend 482 passed (48 files).
  - [x] Part 5 admin exams / bank + the per-student reopen (DECISIONS R6-22…R6-24): `GET /admin/exams/{id}/late`,
    `POST /admin/exams/{id}/reopen` (tests in `test_exam_reopen_r6.py`: late only after the window closed, tried and
    outside students refused, the granted try shows as open for the student and starts with 20 + 10 minutes, a second
    reopen refused, audited, admin only); exam rows carry track / stage / minutes. No migration. Frontend: papers by
    stage, the exam page's paper hero and pill tabs, attempts as cards on phones with «اللي فاتهم الامتحان» (five
    shown, the rest on demand, wa.me after reopening), Egyptian copy in the tabs and the bank, 44 px targets. Unit
    `admin-exams.test.ts` (2), `student-exams.test.ts` (+ the reopened paper), `whatsapp.test.ts` (+1). Preview
    (`preview-r6-admin.mjs`): the list, an exam's settings / questions / attempts (one exam's window closed for the
    check, then put back) and the bank at 1280 light / dark, 390 and 360 dark: no sideways scroll, no text under
    12 px, no small targets left besides the shell's theme switch, no console errors. Backend 484 passed (49 files).
  - [x] Part 6 reports, announcements, settings («النقط»), login, landing (DECISIONS R6-25, R6-26): announcements name
    their stage and load their targets in two queries (new test in `test_announcements.py`), Egyptian copy and v2
    headings across reports / settings / appearance / login / change password, «الباسورد» everywhere, 44 px tabs, row
    actions, theme switches and landing links. Unit `announcements.test.ts`. Preview (`preview-r6-admin.mjs`,
    new `preview-r6-public.mjs` signed out): the five admin pages, change password, landing, login and parent login at
    1280 light / dark, 390 and 360 dark: no sideways scroll, no text under 12 px, no small targets (login's checkbox
    sits in a 44 px label), no console errors. Backend 485 passed (49 files); unit 140; lint, build clean.
    Found on the way: `e2e/exam-runner.spec.ts` no longer matches the runner (see the Playwright item below).
  - [x] Part 7 copy pass, live list and attendance (DECISIONS R6-27, R6-28): no «تعذر / لا يوجد / حدث خطأ / بنجاح / قيد /
    كلمة المرور / تم …» left; one subscription wording; live list by stage with 44 px actions and a flat query count
    (new test in `test_query_counts.py`); attendance pills, circles and status choices 44 px. Preview: `/admin/live`,
    `/admin/attendance`, `/admin/attendance/6` at 1280 light / dark, 390 and 360 dark: no sideways scroll, no small
    text, no small targets, no console errors. Backend 486 passed (49 files); unit 140; lint, build clean.
  - [x] Part 8 Playwright (DECISIONS R6-29): new `e2e/screens.spec.ts` (3 public, 12 admin, 8 student screens at 1280 and
    390, light and dark: 6 tests, 92 screenshots) and `e2e/exam-runner.spec.ts` brought up to the current runner. Both
    green on an isolated E2E stack (`drsoad_e2e`, backend :8001, `next dev` :3001), stopped afterwards.
- [x] R7 cleanup (DECISIONS R7-1 … R7-7)
  - [x] Part 1 dead code, tokens, packages: `is_preview` out of the API; the six admin course routes no screen calls;
    seven unused backend helpers; `coming-soon`, `stat-tile`, `progress-ring`, `courseTag`, six hooks, ten types and
    four UI exports; 55 unused CSS tokens; 12 npm packages and `nh3` / `pytest-asyncio`. Ruff `F,E9` clean (the nine
    old findings fixed); `npm audit` 0; `pip-audit` only the unreachable Pillow advisory. Tables and columns listed with
    row counts in QUESTIONS 11; no migration written, nothing deleted.
  - [x] Part 2 wording (DECISIONS R7-5): no «كورس» anywhere a user reads it; 94 API messages in 26 files Egyptian;
    the student report (JSON, Excel, PDF) and the student hero name the stage; two missed frontend lines fixed.
    Tests: `test_admin_reports.py` checks the stage names; `test_student_import.py` and `unit/groups.test.ts` follow
    the new wording.
  - [x] Part 3 docs and the final check (DECISIONS R7-6, R7-7): SPEC, README, ARCHITECTURE, DESIGN, SECURITY and
    LANDING_PAGE describe the platform as it is; the six replaced designs are in `design/old/`. Final check on the
    isolated E2E stack (`drsoad_e2e`, backend :8001, `next dev` :3001, stopped afterwards): `screens.spec.ts` 6 passed
    (3 public, 12 admin, 8 student screens at 1280 / 390, light and dark), `exam-runner.spec.ts` 1 passed, and the
    brief's click-through (a throwaway Playwright script in `e2e/.artifacts/`) passed: new Basics group → two students
    by quick add → both moved to a new Advanced group → one watches an Advanced lesson (the player's heartbeat; the
    run doesn't load YouTube) and gets 20 points → takes a quiz in the runner → report 100% → guardian phone + portal
    switch → the parent logs in with code + phone and adds the second child. Found and fixed: the next-exam card
    called a Basics quiz «الموك الجاي»; asked: QUESTIONS 12.
- [x] P-F1 foundation (the design-final PROMPT, phase 1; then STOP for the owner)
  - [x] 1.1 the 500s: empty R2 settings («Invalid endpoint») → 503 with a reason (DECISIONS F-1); every GET swept as
    admin, students and parents: no 500 left; a student takes a mock end to end; failed requests show an error with
    retry; report tests for all correct / all wrong / all skipped / mixed on a quiz and a mock.
  - [x] 1.2 read-only audit of DS-000001 … 15, every group, exam and session (`AUDIT-F1.md`).
  - [x] 1.3 the 14 rules in shared code (`exam_scope`, `lesson_scope`, `group_stats.member_averages`,
    `group_points.basics_lessons`, `lib/thresholds.ts`), a test per rule (`test_foundation_rules_f1.py`), migration
    0028 + `app.cli.backfill_mistakes` (DECISIONS F-2 … F-7). Audit after, on a migrated copy: 73 → 0 code problems.
  - [ ] Owner: the data fixes D1–D9 (`AUDIT-F1.md`), excused in the rate (QUESTIONS 13), running 0028 + the backfill
    on real data (QUESTIONS 14).
