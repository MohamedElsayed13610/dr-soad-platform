# Dr. Soad platform — Phase R: restructure, redesign, mobile, cleanup

You are continuing work on this repo (`dr-soad-platform`). Phases P0–P5 and P6 parts 1–2 are done
(`docs/dr-soad/PROGRESS.md`). The owner reviewed the platform and changed several product rules and
the visual language. This document is the full brief. Where it conflicts with `docs/dr-soad/SPEC.md`,
**this document wins**; update SPEC so the two agree.

Work in the phases below, in order. Do not start a phase before the previous one is green.

---

## 0. How to work

1. Read first: `README.md`, `docs/dr-soad/SPEC.md`, `PROGRESS.md`, `DECISIONS.md`, `QUESTIONS.md`,
   `SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `frontend/AGENTS.md`, and the new designs
   in `docs/dr-soad/design/v2/` (start with its `README.md`, then the screenshots in `shots/`).
2. All SPEC §0 ground rules and the hard limits at the top of `PROGRESS.md` still apply: layering
   `api/v1 → services → models`, everything scoped by `academy_id`, new Alembic files numbered after
   `0021_…` and never editing old ones, no push to `upstream`, tests only against `drsoad_test`,
   no deploys, no real messages, no secrets in git.
3. **Stop and ask before deleting any table, column or existing data** (SPEC §0.6). In this brief,
   every destructive step is marked **[ASK]**: prepare it, write the question in `QUESTIONS.md`, and
   leave the data in place until the owner answers.
4. Before coding, add a section `## 16. Phase R` to `SPEC.md` that restates the decisions in §1
   below, and mark the superseded lines in SPEC §3, §4, §12, §13 and in `README.md`
   ("Rules this platform keeps") as replaced. Add the phases to `PROGRESS.md`.
5. One commit per phase part (`R1 (1/2): …`). At the end of each part: backend pytest green (run in
   batches, as `PROGRESS.md` describes), `npm run lint`, `npm run test:unit`, `npm run build` green,
   new behaviour has tests, `PROGRESS.md` updated. Never run pytest and `next build` at the same time.
6. Decisions you take alone go to `DECISIONS.md` (what, why, how to undo). Anything only the owner
   can answer goes to `QUESTIONS.md`; pick the safe default and keep going.
7. UI copy is Egyptian Arabic, RTL. Lesson names, exam titles and math stay LTR (`dir="ltr"` /
   `<bdi>`). Copy exact strings from the v2 design files where a screen has one.

---

## 1. Owner decisions (authoritative)

**Structure**

- D1. This is a math-only platform. **"Courses" disappear from every screen** (admin and student).
  Internally a course stays as the container of a stage's lessons and exams: exactly four per
  academy — EST Basics, EST Advanced, SAT Basics, SAT Advanced.
- D2. There are no private students. **Direct student→course enrolment is removed.** A student gets
  access only through their group.
- D3. **The admin picks Track (EST / SAT) and Stage (بيزكس / أدفانسد) when creating a group.** The
  group behaves as that stage everywhere: lessons, exams, analytics, reports. A Basics group is
  treated as Basics in everything; an Advanced group as Advanced (mocks, scaled score).
- D4. **"رقّي الجروب للأدفانسد" is removed.** Moving students to Advanced = the admin selects
  students, clicks "انقليهم لجروب جديد", and creates a new group (track, stage, schedule). The
  students move with their points.
- D5. Students in an Advanced group still see the Basics lessons of their track, read-only, under
  the label **"مراجعة"**.

**Lessons and exams (student side)**

- D6. The student menu item is **"الدروس"**: one card per lesson (a notebook, see design). Clicking
  it opens a page with **the lesson video only, played inside the platform page** in the platform's
  own player: play/pause, seek bar, time, speed, volume, full screen, and the moving watermark
  with the student's code. The owner's reference is the lesson page of his other platform
  (Dr. Math). The lesson never sends the student to Zoom or to another tab.
- D7. **Exams live only in "الامتحانات".** No quiz button on the lesson page.
- D8. The exams page has **three tabs**: **الحالية** (upcoming, available, in progress), **متأخرة**
  (deadline passed and never submitted), **اتسلمت** (submitted / completed).
- D9. Clicking a submitted exam opens **the full report directly** — one page with the score, all
  analytics and every question with the right answer and its explanation. The student is never sent
  through an intermediate page or to several pages to see the whole picture.

**Points**

- D10. Points are **earned automatically** from three sources: attending a live session, watching a
  recorded lesson for the first time, and exams. **Manual editing by the admin stays** next to it.

**Parents**

- D11. The parent portal is a **separate portal with its own login page**. A parent logs in with
  **the child's code (`DS-…`) + the parent's own phone number**; the system checks that this phone
  is the guardian phone saved for that student. No password.
- D12. Inside the portal the parent can **add another child** by entering that child's code; it is
  accepted only if the same phone is that child's guardian phone. **Each student has one guardian
  phone only.**

**Design**

- D13. The UI uses real objects (design v2): **students = folders**, **groups = file boxes on two
  shelves (Basics shelf, Advanced shelf)**, **lessons = spiral notebooks**, **exams = clipped exam
  papers**. Inside a group: analytics on top, then the students as a leaderboard; clicking a student
  opens their file.
- D14. Light and dark mode both get a real pass (§R5). Everything must work on phones (§R6).
- D15. The student card shows name, phone, **address** and group. `StudentProfile` has no address
  field today: add one (optional).
- D16. When the work is finished, **clean the code of every leftover** (§R7).

**Later, not in this brief:** fixing Advanced mock exams, goal/countdown and the weekly challenge
(SPEC §8, §9). Do not touch them beyond what the changes here force.

---

## R1. Structure: stage on the group, courses hidden, no direct enrolment

**Backend**

1. Guarantee the four stage courses per academy (D1). Write an idempotent service
   (`services/stages.py`) that finds or creates the course for a `(track, stage)` pair. If an
   academy already has **more than one** course for the same pair, do not merge or delete anything:
   list them in `QUESTIONS.md` and stop R1 for that academy **[ASK]**.
2. Group create/update takes `track` and `stage` (required on create) instead of `course_id`. The
   service resolves and stores `course_id` itself. `GroupCourseEnrollment`: every group is granted
   its own stage course; an Advanced group is also granted the Basics course of the same track,
   flagged as review (D5) — add a boolean `is_review` (migration) instead of inferring it.
3. Remove `groups.promote` and its endpoint, schema, audit action and tests (D4).
4. New endpoint `POST /admin/groups/move-students` with
   `{ student_ids: int[], target: { group_id } | { new_group: { name, track, stage, schedule_text } } }`.
   One transaction: create the group if needed, move each membership with
   `group_points.place_in_group` (points row travels with the student), write one audit entry.
   A student still has exactly one group (keep the unique index on `user_id`).
5. Access (`services/access.py`): stop reading `Enrollment`. Remove the three writers in
   `services/students.py` (create with `course_ids`, bulk `enroll`, `enroll_student`) and their
   endpoints/schemas. Before that, add a one-off check (CLI command, also run in a test) that lists
   students who have a direct enrolment but no group; write the count and names to `QUESTIONS.md`.
   Leave the `enrollments` table and its rows untouched **[ASK]** — dropping it is part of R7 only
   after the owner confirms.
6. `StudentProfile.address` (nullable text, max 200): migration, schemas, student create/update,
   Excel import/export column, admin list payload.
7. Exams and live sessions keep `course_id` internally, but every admin form that asked for a course
   now asks for **track + stage** (or a group) and the backend resolves the course.

**Frontend**

1. Remove "الكورسات" from the admin rail; add **"الدروس"** (`/admin/lessons`): four tabs
   (EST بيزكس, EST أدفانسد, SAT بيزكس, SAT أدفانسد), each the lesson list of that stage with
   add / edit / reorder / upload material / set recording. Reuse the logic of
   `app/admin/courses/[id]/page.tsx`; delete the course list and course form.
2. Group form (`components/groups/group-form-dialog.tsx`): name, track, stage (with the hint text
   from the design), schedule. No course select. Group page: remove "assign course" and the promote
   button.
3. Students: remove `course_ids` from `student-form.tsx` and "AddCourse" from `profile-cards.tsx`.
   Add the address field. Add selection mode + "انقليهم لجروب جديد" + the new-group dialog
   (design `Main.dc.html`, `start="move"`).
4. Replace the word "كورس" everywhere in UI copy (≈30 files, `rg "كورس" frontend/src`): use
   "المرحلة", "الدروس" or the group, whichever the sentence means. `lib/analytics.ts`,
   `lib/student-home.ts`, announcements targeting ("لكورساتك" → by group or stage) included.
5. Old routes redirect: `/courses`, `/courses/[id]` → `/lessons`;
   `/courses/[id]/lessons/[lessonId]` → `/lessons/[lessonId]`; `/admin/courses*` → `/admin/lessons`.

**Tests:** group create with each track/stage, review grant for Advanced, move-students (existing
group, new group, points preserved, rollback on a bad id), access without `Enrollment`, address
round-trip, redirects.

---

## R2. Lessons and the in-page player

A Zoom recording page cannot be embedded in another site. The owner's other platform (Dr. Math)
solves it the way we will: **the backend fetches the recording from Zoom and streams it to the
page's own `<video>` player**. There the player's source is
`/api/v1/storage/zoom/recording.mp4?token=<JWT>`, a 6-hour signed token carrying an encrypted
recording reference, the user id and `type: "zoom_access"`. Build the same thing here. No upload
step for the teacher and no extra video host. If the owner hands over that implementation, port it
instead of inventing a new one.

**Zoom connection**

1. Zoom **Server-to-Server OAuth** app on the teacher's Zoom account, with read access to cloud
   recordings. Credentials come from environment variables (`ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`,
   `ZOOM_CLIENT_SECRET`), never from the database or git; document them in `docs/DEPLOYMENT.md`
   and `.env*.example`. Settings page shows only "Zoom متوصل / مش متوصل" with a test button.
2. `services/zoom.py`: token cache (refresh before expiry), list cloud recordings by date range,
   get one meeting's recording files, pick the MP4 (screen share with speaker view first). All
   calls time-boxed, retried once, and mocked in tests.

**Admin: linking a lesson to its recording**

3. Lesson form, field "فيديو الدرس": button **"اختاري تسجيل من Zoom"** opens a picker of recent
   cloud recordings (topic, date, duration; search and date filter). Pasting a Zoom share link
   also works: match it to a recording through the API. Store the meeting UUID, the recording file
   id, duration and size on the lesson — never the download URL. YouTube and Drive links keep
   working through `services/video.py`.
4. Existing lessons that hold a plain Zoom link: resolve them to a recording with the same
   matching, in a one-off command that reports what it could not match. Until matched they keep
   today's audited redirect, with a badge "لسه لينك Zoom" on `/admin/lessons`.

**Streaming endpoint**

5. `GET /me/lessons/{id}/playback` (access-checked) returns the player source:
   `/api/v1/storage/zoom/recording.mp4?token=…`. The token is a signed JWT with the lesson id, the
   user id, `type: "zoom_access"` and an expiry (6 h at most); it is useless for any other lesson
   or user, and the session must belong to the same user.
6. `GET /storage/zoom/recording.mp4`: validate the token, get a fresh download URL from Zoom on the
   server, and **stream** the bytes to the client with full HTTP Range support (206,
   `Content-Range`, `Accept-Ranges`, `Content-Length`) so seeking works. Never buffer the file in
   memory, never redirect the browser to Zoom, never expose the Zoom URL or the Zoom access token.
   `Cache-Control: private, no-store`. Cap concurrent streams per user (2) and in total (setting),
   close upstream connections when the client disconnects, and rate-limit token issuing.
7. This endpoint carries every viewer's video through our server. Keep it async and isolated from
   the rest of the API (own router and connection pool), add its bandwidth and concurrency to
   `docs/DEPLOYMENT.md`, and add a health metric for active streams.
8. If Zoom no longer has the recording (deleted or expired by the account's retention setting):
   the student sees "التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.", and the lesson gets a badge
   "التسجيل اتمسح من Zoom" in the admin list.

**Student**

9. `/lessons` (dock item "الدروس", replaces `/courses`): the notebooks grid from `Lessons.dc.html`.
   Lessons of the student's current stage first; for Advanced students a second section "مراجعة"
   with the Basics lessons (D5). States on each notebook: new ("+N نقطة", "شوف الدرس"), in progress
   (bookmark ribbon, "واقف عند m:ss", "كمّل الدرس"), watched (stamp "خدت الـ N ✓", "شوفه تاني").
10. `/lessons/[id]` (design `start="video"`): back button, lesson title, the player,
   previous/next lesson. **No quiz button** (D7). If the lesson has materials, show them as a small
   "ملفات الدرس" row under the player; nothing else on the page. Record this in `DECISIONS.md`.
11. The player (`components/lesson/lesson-player.tsx`), one component for Zoom recordings:
   a `<video>` element with **our own controls** as in the design — play/pause, seek bar, current /
   total time, speed (0.75×–2×), volume, full screen — plus keyboard (space, arrows, F, M), a
   large centre play button, remembered position ("كمّل من m:ss"), buffering and error states, and
   the existing `MovingWatermark` (student code + name + date) kept on top in full screen too.
   On phones the seek bar sits on its own row and volume is hidden (design, phone artboard).
   YouTube / Drive lessons keep their current embed with the watermark.
12. The video reaches the browser only through the streaming endpoint above. Add
    `controlsList="nodownload"`, disable the context menu and picture-in-picture. Write in
    `SECURITY.md` that this deters casual copying and the watermark identifies leaks; it is not DRM.
13. On the first full watch: the "+N" burst from the design (`start="won"`), the new total, and the
   sticker line if a threshold was crossed.

**Watch tracking (needed for points)**

14. Replace the client-sent `completed` flag (`lessons.update_progress`) with server-side tracking:
   table `lesson_watch(user_id, lesson_id, max_position_s, watched_s, last_ping_at,
   first_completed_at)`, unique `(user_id, lesson_id)`.
15. The player sends a heartbeat every 10 s while playing (`position_s`). The server accepts a ping
   only if the lesson is accessible to the user, and credits at most
   `elapsed wall-clock × playback-rate cap (2) + 5 s` since the previous ping; `max_position_s`
   can only grow by the credited amount. A lesson is complete when `watched_s ≥ 90 %` of its
   duration. On a first watch the UI does not let the student seek past `max_position_s`; the
   server ignores jumps anyway. Rate-limit the endpoint.
16. Tracking covers Zoom recordings played in our player and YouTube (IFrame API). Drive embeds and
    unmatched Zoom-link lessons
    cannot be tracked: they never complete and give no points; say so in the admin lesson form
    ("الفيديو ده مش هيتحسبله مشاهدة ولا نقط").
17. Migrate existing `LessonProgress.completed = true` rows into `lesson_watch` as completed without
    awarding points. Keep the old table until R7 **[ASK]**.

**Tests:** Zoom service with a mocked API (token refresh, list, pick MP4, deleted recording),
playback token (wrong user, wrong lesson, expired), range requests through the stream (start,
middle, end, client disconnect), stream caps, heartbeat credit maths (normal, paused, 2× speed, forged position, two
tabs), completion at 90 %, no completion for untracked providers, review lessons readable but not
editable, share-link matching.

---

## R3. Automatic points

1. New table `point_events(id, academy_id, user_id, group_id, kind, ref_type, ref_id, points,
   created_at, created_by)` with a unique index on `(user_id, kind, ref_type, ref_id)` so nothing is
   awarded twice. (The old `point_ledger` was dropped in migration 0010; do not resurrect it.)
   `group_points.points` stays the running total, so standings, snapshots and stickers keep working;
   every change to it goes through one service function that writes the event and updates the total
   in the same transaction.
2. Events:
   - `live_attend` — on `join_session`, when the attendance row becomes `present` or `late`.
   - `lesson_first_watch` — when `lesson_watch.first_completed_at` is set (R2.15).
   - `exam_first_attempt` — on submit/grade of the **first** attempt only:
     `round(score % × max)`.
   - `manual_adjust` — the admin's pencil / ±10 buttons; store the delta and `created_by`.
3. Values live in academy settings, editable by the primary admin on the settings page, under
   "النقط". **The owner has not confirmed the numbers.** Ship these defaults and list them in
   `QUESTIONS.md`: on time 20, late 10, absent 0, first full lesson watch 20, quiz max 50,
   mock max 100. Setting a value to 0 switches that source off. The prototypes show the default 20.
4. Changing an attendance row by hand (admin) adjusts the event (present → absent removes the
   points); reopening an exam does not award again.
5. Points follow the student when moved between groups (already true). A student with no group
   earns nothing.
6. Student: a "نقطي جت منين" list on the points card (last 20 events, Egyptian labels). Admin: the
   same list on the student file. Leaderboard, weekly snapshot and stickers unchanged.
7. Sticker thresholds (250 / 500 / 1000 / 1500 / 2000) were set for manual points; automatic
   points may make them too easy. Do not change them; add the question to `QUESTIONS.md`.
8. Update SPEC §4 and the README rule ("Points are per group and set manually…") to the new rule.

**Tests:** each event once only, late vs on time, attendance edit reverses, first attempt only,
manual adjust, move between groups, settings validation, concurrency on the unique index.

---

## R4. Parent portal

1. Routes: `/parent/login` (own page; link "ولي أمر؟" on the landing page and under the student
   login), `/parent`, `/parent/attendance`, `/parent/grades`, reports tab. The shared login page no
   longer accepts parents.
   P6 part 3 (monthly report PDF and the portal's "التقارير" tab) is still open in `PROGRESS.md`:
   finish it here, behind the new login.
2. `POST /parent/auth/login { student_code, phone }`. Normalise the phone (Arabic digits → Latin,
   strip spaces/dashes, `+20` / `0020` → `0`). Find the student by code; succeed only if
   `StudentProfile.guardian_phone` normalised equals the input **and** the portal is enabled for
   that student. Then find-or-create the parent user + `ParentProfile(phone)` + `ParentLink`, and
   issue a parent session.
3. `POST /parent/children { student_code }`: link another child only if that child's guardian phone
   equals the logged-in parent's phone. `ParentLink` unique on `(parent_user_id, student_user_id)`.
4. Security (update `SECURITY.md`; this login has no secret, so these are not optional):
   - One generic error for every failure: "البيانات مش مطابقة. راجع كود ابنك ورقم موبايلك المتسجل عند
     د. سعاد." Same response time and status whether the code exists or not.
   - Rate limits per IP, per phone and per student code: 5 failures → locked 15 minutes
     ("جربت كتير. جرّب تاني بعد 15 دقيقة، أو كلّم د. سعاد."). Audit every attempt.
   - The portal is strictly read-only and scoped to linked children. It never shows another
     person's phone, the student's own phone, addresses, or admin notes not marked
     `visible_to_parent`.
   - Parent sessions: 7 days, own cookie scope; a parent session can call only `/parent/*`.
   - Per-student switch "بوابة ولي الأمر" on the student file (default on when a guardian phone
     exists). Off, or no guardian phone → the same generic error.
   - Changing a student's guardian phone removes the `ParentLink`s that no longer match.
5. Remove the old flow: phone + generated code, forced password change for parents, the
   "فعّل بوابة ولي الأمر" invite block in the add-student form (keep guardian name / relation /
   phone fields), `components/students/parent-portal.tsx` invite UI. Existing parent users stay;
   their passwords are no longer used **[ASK]** before deleting any parent row.
6. UI: `Parent.dc.html` (phone first): login, home with child chips and "+ ابن تاني" bottom sheet,
   folder-style child card, absence alert, stats, last exams, strong / needs review, teacher note,
   subscription + WhatsApp button, bottom tabs.

**Tests:** phone normalisation table, generic error on every failure path, lockout, add child
(match / mismatch / duplicate), disabled portal, scope (a parent can never read an unlinked
student), guardian phone change unlinking.

---

## R5. Design system v2

The v2 files are drawn in the `plum_lime` preset. **Do not hard-code their plum/lime values**: keep
the theme system (`lib/themes.ts`, `BrandingEffect`, `globals.css` tokens) and map the design onto
it, so all seven presets and the custom theme keep working and keep passing the existing contrast
checks.

1. **Tokens** (`globals.css`, both themes, plus `docs/DESIGN.md`):
   - Page background becomes a soft wash (two large radial tints over `--bg`), see `--wash`.
   - Elevation: light = soft plum-tinted shadow under every panel; dark = 1 px top highlight + deep
     shadow (`--sh`, `--fsh` in the design). Dark surfaces get one more step of separation and the
     muted text gets lighter (design values: bg `#150A1B`, surfaces `#24132F` / `#33203F`, line
     `#523764`, muted `#CDBAD6`). Light: page `#F6F1E8`, line `#E1D3E5`, muted `#664A6D`.
   - Paper tokens for objects: `--paper`, `--paper2` (both themes).
   - In light mode the admin rail is light (surface + border), not the deep theme colour.
   - Status colours do not change: green ≥ 80, amber 50–79, red < 50.
2. **Object palette** — eight fixed two-tone pairs (front colour, deep colour), same in every
   theme, white text on both (all ≥ 4.5:1):
   `#0C8060/#0A4F6B`, `#2A52D9/#3A1D9A`, `#B02A7E/#5F1C8A`, `#0A7C92/#123E82`,
   `#C2510A/#8E1838`, `#6A41D4/#3F2196`, `#C22D4B/#7C1A5A`, `#2F7A2A/#1F5A3A`.
   Blend: `radial-gradient(ellipse at 4% 125%, deep 0%, deep 34%, transparent 82%), front`.
   Groups store a `color_key` (0–7; assigned round-robin on create, editable in the group form).
   A student's folder, file header and parent card use their group's pair. Lessons take the pair by
   their order in the stage. Put the pairs in one module (`lib/object-palette.ts`) with a unit test
   for contrast.
3. **Components** (`components/objects/`), each keyboard-reachable, with visible focus and a
   reduced-motion fallback:
   - `StudentFolder` — tab with group name, paper sheet with sticker name + level chip, front flap
     with name / phone / address; selectable (check badge).
   - `GroupBox` + `Shelf` — box with handle slot, paper label (name, schedule, progress), counts
     row; one folder tab per member (max 8) rising out of the box; shelves "البيزكس" and
     "الأدفانسد" with a plank under each row.
   - `LessonNotebook` — spiral rings on the right, cover in the lesson's pair, paper label, status
     tag or stamp, CTA; the cover opens on hover/focus.
   - `ExamPaper` — clip, paper with a coloured top edge by kind (Quiz / Mock), meta, deadline, CTA;
     red stamp "فات ميعاده" when late; round score badge when submitted.
   - `FileHeader` — the "ملف الطالب · DS-…" / "ملف الجروب · EST · أدفانسد" tab + two-tone hero.
4. **Motion** (the owner's complaint: the app does not feel smooth):
   - Route transitions: a short rise/fade on page content (`app/**/template.tsx` or the View
     Transitions API), and the top progress bar from the design while data loads.
   - Skeletons shaped like the real content on every list (folders, boxes, notebooks, papers).
   - Staggered entrance for grids (≤ 12 items staggered, the rest together).
   - The nav highlight slides between items (admin rail, student dock, tabs).
   - Opening a card grows it into the detail page's hero (FLIP, as in the prototypes).
   - `prefers-reduced-motion`: everything above becomes instant.
   - Hover lifts/tilts only inside `@media (hover: hover)`; touch gets `:active` feedback instead.
     Fix the existing `hover:-translate-y-2.5 hover:scale-[1.12]` on the student dock and the other
     ungated hover transforms (`rg "hover:(-?translate|scale|rotate)" frontend/src`).
5. **Charts**: axis ticks at 0/25/50/75/100, filled area under the main line, dashed reference
   line, value labels that never overlap the line, a visually hidden data table (already done in
   `trend-chart.tsx`; do the same for the others).

---

## R6. Page-by-page pass (desktop and phone)

Global phone rules, apply everywhere and check at **360, 390, 768 and 1280 px, in both themes**:

- Touch targets ≥ 44 px. No text under 12 px (`rg "text-\[(9|10|10\.5|11)px\]" frontend/src` finds
  the current ones). Inputs use ≥ 16 px text so iOS does not zoom.
- No horizontal page scroll. Wide tables become cards on phones, or scroll inside their panel with
  the first column sticky. Charts keep a readable minimum width and scroll inside their panel.
- Dialogs become bottom sheets on phones; nothing important sits under the dock; respect
  `env(safe-area-inset-*)`.
- Thin themed scrollbars instead of the default ones.
- Student dock on phones: 4 items + **"المزيد"** (الرئيسية, الدروس, اللايف, الامتحانات, المزيد →
  أخطائي, تحليلاتي, حسابي). Today it is 7 items in a horizontally scrolling bar and the last ones
  are hidden. Desktop keeps 7.
- Admin on phones: keep the drawer, but the top bar shows the current section name; in the design
  the two-item prototype uses a compact top bar.
- Add Playwright screenshot specs (the repo has `frontend/e2e`) for the main student, admin and
  parent screens at 390 and 1280, both themes, and look at them before closing the phase.

Pages still in the inherited (Talent) look — plain `rounded-lg border` cards, formal Arabic, no
motion. Rebuild each with the v2 tokens, objects and motion:

| Area | Page | What to do |
|---|---|---|
| Student | `dashboard` | Keep the layout. Remove `CoursesCard`; "كمّل" points to the next lesson notebook. Access-blocked messages in Egyptian. Add "نقطي جت منين". |
| Student | `lessons`, `lessons/[id]` | R2. Delete `courses/*` pages after the redirects. |
| Student | `exams` | Three tabs with counts (D8), `ExamPaper` cards, empty text per tab. By `StudentExamStatus`: `upcoming`, `available`, `in_progress` → الحالية; `expired` with no graded attempt → متأخرة; `submitted`, `completed`, or `expired` with a graded attempt → اتسلمت (link to `/exams/attempt/{latest.attempt_id}/report`). الحالية → pre-start / resume. متأخرة → locked paper with the stamp and "اطلب من د. سعاد تفتحه" (WhatsApp button); the admin can reopen from the exam's attempts tab. اتسلمت → **straight to the report** (D9). Tab in the URL (`?tab=`). |
| Student | `exams/[id]` (pre-start) | Paper style; rules as a short checklist; one clear start button. Not shown for submitted exams. |
| Student | `exams/attempt/[id]` | Works on phones already; verify the question palette, the reference sheet and long choices at 360 px; keep autosave untouched. |
| Student | `exams/attempt/[id]/report` | One page (D9): paper hero with score, level, time, rank, group average → "أهم الملاحظات" → صح/غلط + by difficulty → level per lesson/topic → every question with your answer, the right one and the explanation. No button that leads to another page to see the rest. The existing report components already hold most of this: merge them into this order (design `Exams.dc.html`, `start="report"`). Mocks keep the scaled-score block on top. |
| Student | `live`, `mistakes`, `analytics` | Already in the new look. Apply v2 tokens, motion and the phone rules; charts as in R5.5. |
| Student | `notifications` | Rows are clickable `div`s: make them buttons/links, unread style, Egyptian copy. |
| Student | `profile` | Still a placeholder card. Make it the student's own "file": name, code, group, stage, guardian phone (read-only), change password, theme toggle, logout. |
| Admin | `admin` (home) | Inherited stat tiles and formal copy ("مرحبًا … نظرة عامة", "إجمالي الطلاب", "الكورسات"). Rebuild: today's sessions, exams open now, groups shelf preview, "محتاجين منك دلوقتي" list, last activity. |
| Admin | `students` | Folders grid with search + group chips + selection mode (design). Keep a compact table view as a toggle for bulk work; on phones only folders. Subscription and account state appear on the folder's paper sheet. |
| Admin | `students/[id]` | `FileHeader` + the analytics blocks from the design; points history; parent-portal switch; address. |
| Admin | `students/new`, `students/import` | Quick add from the design (one by one with Enter, or paste a list with duplicate / missing-phone checks and undo). Keep Excel import as a third tab. |
| Admin | `groups`, `groups/[id]` | Shelves + boxes; group page = `FileHeader`, KPIs, leaderboard with ±10, "محتاجين منك دلوقتي", trend chart, attendance per session, lesson matrix, exams table (design `start="group"`). |
| Admin | `lessons` | R1 (ex-courses). |
| Admin | `live`, `attendance` | v2 tokens; attendance grid already adapts; row actions ≥ 44 px. |
| Admin | `bank`, `exams/*` (list, detail tabs, builders) | List as `ExamPaper` cards grouped by stage; the three detail tabs (questions, answer key, attempts) in the new look; attempts table → cards on phones; add "افتحي الامتحان للطالب ده تاني" for late students. |
| Admin | `reports`, `announcements`, `settings`, `settings/appearance` | v2 tokens, Egyptian copy, phone rules. Announcements target a group or a stage, not a course. Settings gain "النقط". |
| Shared | `login`, `change-password`, landing | New look; student login only on `/login`; landing drops "كورسات" wording. |
| Parent | all | R4. |

**Copy pass.** About 120 formal-Arabic strings remain
(`rg "تعذر|لا يوجد|لا توجد|يرجى|الرجاء|حدث خطأ|بنجاح|كلمة المرور|قيد |حاليًا" frontend/src`). Rewrite in
the voice the redesigned screens already use, for example: "تعذر تحميل …" → "مقدرناش نحمّل …، جرّب
تاني"; "لا يوجد …" → "مفيش … لسه"; "تم التسليم" → "اتسلم"; "كلمة المرور" → "الباسورد";
"تعليم الكل كمقروء" → "علّم الكل اتقرا". Admin screens address the teacher in the feminine, as the
redesigned pages do ("ضيفي", "اختاري", "ابعتي"); student and parent screens stay neutral/masculine as
they are now. Backend error messages shown to users get the same pass.

---

## R7. Cleanup

Do this last, as its own commits, with the full test suite before and after.

1. Dead code from this brief: `promote`, direct-enrolment services/endpoints/schemas/hooks,
   course list/detail pages and `course-card.tsx`, `courseTag` uses that no longer render,
   `Lesson.is_preview` and the "تعريفي" badge, the parent invite/password flow, `coming-soon.tsx`
   if unused, the old lanes components (`group-lane-card.tsx`, `group-panel.tsx`) once replaced.
2. Tables/columns no longer read: `enrollments`, `lesson_progress`, `lessons.is_preview`, parent
   password fields. **[ASK]** — list them with row counts in `QUESTIONS.md`; write the drop
   migrations only after the owner says yes.
3. Tokens: remove the unused `--accent-*-fg/soft/bar` course accents and any `--brand-*` /
   `--gold-*` alias with no remaining use.
4. Run and fix: `ruff`, `vulture` (or equivalent) on the backend; `eslint`, `tsc --noEmit`, and
   `knip` (or `ts-prune`) on the frontend for unused files, exports, hooks, types and dependencies.
   Remove unused npm/pip packages; re-run `npm audit` and `pip-audit`.
5. Search for leftovers: `rg -i "talent|كورس|course" frontend/src` should return only internal
   identifiers that are still needed; no user-visible "كورس" anywhere.
6. Docs: SPEC, README rules, ARCHITECTURE, DESIGN, SECURITY, PROGRESS all describe the platform as
   it is now. Old design files replaced by v2 are moved to `docs/dr-soad/design/old/`.
7. Final check: backend suite, unit tests, lint, build, Playwright screenshots, and a manual
   click-through of: add students → group → move to a new Advanced group → student watches a lesson
   and gets points → takes a quiz → opens the report → parent logs in and adds a second child.

---

## Open questions to copy into `QUESTIONS.md` now

1. Point values (R3.3) — defaults shipped, owner to confirm.
2. Zoom (R2.1): the teacher must create the Server-to-Server OAuth app and give the three values.
   How long does her Zoom account keep cloud recordings? If they are deleted after a period,
   lessons will lose their video; uploading the file to the platform's storage would then be
   needed as a fallback.
3. Can a student still take an exam after its deadline, or only when the admin reopens it? Built as:
   locked until reopened.
4. Sticker thresholds with automatic points (R3.7).
5. Lesson materials on the lesson page (R2.10): shown as one small row; hide them completely?
6. Every **[ASK]** item above (duplicate stage courses, `enrollments`, `lesson_progress`, parent
   rows).
