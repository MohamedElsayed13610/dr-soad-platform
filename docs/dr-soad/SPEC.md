# Dr. Soad Hassan Platform — build spec for Claude Code

This repo is a copy of `talent-academy-LMS1`. We turn it into a single-teacher platform for
**Dr. Soad Hassan**, who teaches **EST and SAT Math** online. Keep the stack and the code
patterns that already exist; change only what this spec asks for.

- Design reference: `docs/dr-soad/design/v2/*.dc.html` (students, groups, student file, lessons, exams list
  and report, parent portal) and `docs/dr-soad/design/*.dc.html` for the other screens; the files v2
  replaced are kept in `docs/dr-soad/design/old/` for reference only. Open them for layout,
  spacing, colors, copy and animation. Ignore their template syntax (`<x-dc>`, `<sc-for>`,
  `<sc-if>`, `{{ }}`, `class Component extends DCLogic`): it is a design-tool format, not code to
  copy. The JS inside each file shows the sample data and the rules (thresholds, formulas).
- Screenshots in `docs/dr-soad/reference/` are the result page the teacher wants (01–04).
- Her photo with no background: `docs/dr-soad/reference/dr-soad-cutout.png` → copy to
  `frontend/public/dr-soad.png`.
- All UI copy is Egyptian Arabic, RTL, exactly as written in the design files. Lesson names,
  question text and math stay English/LTR (`dir="ltr"`).

## 0. Ground rules

1. Work phase by phase (section 14). One commit per phase. At the end of each phase:
   backend tests pass (`pytest`), frontend `npm run lint` and `npm run build` pass, and new
   behaviour has tests.
2. Migrations: new Alembic files after `0006_…`, numbered `0007_…` onward. Never edit old ones.
3. Backend: keep the layering `api/v1/*` → `services/*` → `models/*`, Pydantic schemas in
   `schemas/*`, everything scoped by `academy_id` like today.
4. Frontend: Next.js app router, TanStack Query hooks in `src/hooks`, shared types in
   `src/lib/types.ts`, UI kit in `src/components/ui`. Add `recharts` for charts.
5. Read `docs/ARCHITECTURE.md` and `docs/DESIGN.md` first; update them when you change a rule.
6. Stop and ask before deleting any table or data that already exists.

## 1. Branding and identity

- Name everywhere: **Dr. Soad Hassan**. Subtitle: `EST · SAT Math`. Seed
  `academy_settings.display_name = "Dr. Soad Hassan"`.
- Remove every hard-coded "Talent Academy", "American Diploma", "أكاديمية" and `talent-logo.png`
  use (see `frontend/src/components/brand.tsx`, `app/layout.tsx`, `app/page.tsx`,
  `app/login/page.tsx`, lesson page, admin settings, status badge, profile). Rename CSS class
  prefixes `talent-*` to `ds-*`.
- Logo mark: the hexagon + "S" SVG used in the designs (make it `components/brand-mark.tsx`).
  Keep an upload slot for a real logo in Appearance settings.
- Fonts via `next/font/google`: **Readex Pro** (UI, Arabic + Latin) and **Space Grotesk**
  (numbers, scores, codes).
- Student type `academy/external` is no longer meaningful: keep the column, hide it in all UI.
- There is no physical center: everything is online. Remove any "سنتر" wording.

## 2. Theme system (Appearance settings)

Design: `Admin-Appearance.dc.html`.

- Add `academy_settings.theme_key` (string, default `plum_rose`) plus `custom_primary`,
  `custom_accent` (hex) for the custom theme. Keep `primary_color/accent_color` working.
- Presets (bg = main dark, accent, page background):
  | key | name | bg | accent | page |
  |---|---|---|---|---|
  | plum_rose (default) | برقوقي وروز | #3A1240 | #E0577A | #FFF8F5 |
  | plum_lime | برقوقي وليموني | #3A1240 | #D7F171 | #FBFAF4 |
  | plum_sky | برقوقي وسماوي | #3A1240 | #9AD8F5 | #F7FBFD |
  | graphite_magenta | جرافيت وماجنتا | #1F1A24 | #FF4F9A | #F7F5F8 |
  | mauve_olive | موف وزيتوني | #5B3A5E | #A8C3A0 | #FAF8F3 |
  | lilac_milk | ليلكي حليبي | #2D1846 | #9B7BE0 | #F3EEFB |
  | peach_plum | خوخي وبرقوقي | #3A1240 | #FF8F6B | #FFF0E8 |
  | custom | لون مخصص | custom_primary | custom_accent | #FBF8F8 |
- Default token set (plum_rose): deepest `#2A0C30`, plum `#3A1240`, rose `#E0577A`,
  rose-light `#F3B6C6`, blush `#FCEFF3`, page `#FFF8F5`, text muted `#8A4A64`, border `#F3D3DD`.
- `BrandingEffect` applies the selected preset as CSS variables. Only the primary admin can
  change the theme. Students can only switch light/dark (existing toggle).
- **Status colors never change with the theme** (used in all analytics):
  Mastered ≥ 80% green (`#2FB572`, soft `#E6F5EC`, text `#17663C`);
  Needs work 50–79% amber (`#E9A23B`, `#FFF5E0`, `#8A5A00`);
  Needs improvement < 50% red (`#E5534B`, `#FDEDEB`, `#9B2C22`).
  Best/Worst topic split on the result page is 60%. Put all thresholds in one constants file
  (backend + frontend).

## 3. Tracks, courses and stages

> **Replaced in part by §16 (D1–D5):** courses are internal only (four per academy), the group's track + stage
> decide everything, and there is no direct enrolment.

- `courses.track`: enum `est | sat`. `courses.stage`: enum `basics | advanced`. A course is the internal
  container of one stage's lessons and exams, made on demand by `services/stages.stage_course` (one per
  track + stage); there is no course form, list or page, and screens name the stage («EST · بيزكس»).
- A student is in **one stage at a time**, given by their group's course. Basics = lessons +
  quizzes. Advanced = mock exams from real past exams. Basics results stay saved and visible
  after the move.
- Student home, "تحليلاتي" and the student profile always show the current stage, with a way
  to open the finished stage's history (see designs).

## 4. Groups and points

> **Replaced in part by §16 (D3, D4, D10):** no "promote group"; points are earned automatically and manual
> editing stays next to it.

Design: v2 `Main.dc.html` (`groups`, `group`, `move`), `Student-Home.dc.html`.

- `student_groups` gets `course_id` (current course), `schedule_text`.
- Groups page (PHASE-R R6, design v2 Main `groups`): a shelf per stage (Basics / Advanced, plus one for
  groups with no stage yet), a box per group with progress, count, attendance %, average; the box opens
  the group's file.
- Group file (design v2 Main `group`, one request `GET /admin/groups/{id}/file`): hero with the group's
  average and a note, six numbers, the leaderboard by points with +10 per student, «محتاجين منك دلوقتي»
  (up to 4: no exams / average < 50 / attendance < 80 / last exam down), the group's mean per exam
  against the top score, attendance per session (last 12), the lesson matrix with the weakest lesson,
  the exams table; move / remove a student, add a whole grade, edit and delete the group.
- **Moving to Advanced** (§16 D4): there is no group promote. The admin selects students, «انقليهم لجروب
  جديد», and creates the new group (track, stage, schedule); the students keep their points.
- **Points are per group: earned automatically, and the teacher can still change them** (§16 D10,
  built in R3; P1 had manual points only).
  - `group_points(group_id, user_id, points int, updated_by, updated_at)`, unique `(group_id, user_id)`,
    stays the running total that standings, snapshots and stickers read.
  - `point_events(id, academy_id, user_id, group_id, kind, ref_type, ref_id, points, created_at,
    created_by)`, unique `(user_id, kind, ref_type, ref_id)`: every change to a total is an event, written
    in the same transaction by one service (`services/points.py`). The old `point_ledger` (dropped in
    0010) is not brought back.
  - Sources: `live_attend` (joining a live session: on time / late; absent when the scheduler closes
    attendance), `lesson_first_watch` (the first full watch of a tracked lesson, by the player's
    heartbeat), `exam_first_attempt` (the first finished attempt of a quiz or mock:
    `round(score % × max)`, halves up; practice and challenge exams pay nothing), `manual_adjust` (the
    pencil / ±10, stored as the change and who made it).
  - Values on الإعدادات → «النقط» (primary admin only): on time 20, late 10, absent 0 (0 or a
    deduction), first full lesson watch 20, quiz max 50, mock max 100. 0 switches a source off.
  - The attendance event always matches the mark: the teacher changing present → absent (or excused,
    or unmarked) takes the points back; absent → late gives the late value. A reopened exam's later
    attempts award nothing, even when the first scored 0.
  - Moving a student to another group moves their points row and its events with them; later changes
    land in the group they are in now. A student with no group earns nothing.
  - «نقطي جت منين»: the latest 20 events, newest first, on the student's points card and on the
    student file (admin).
- Student dashboard:
  - Points card: total in this group, rank "4 من 24", progress to next sticker.
  - **Miss Soad stickers**: unlocked by points thresholds 250 برافو, 500 شاطر,
    1000 عاش يا بطل, 1500 خد قلبي, 2000 أسطورة الماث (thresholds editable in settings).
    Locked ones are greyscale with the needed points.
  - **Group leaderboard**: classmates in the same group with name, points, rank, and trend
    arrow (compare with a weekly snapshot; add a small `group_points_snapshots` table or compute
    from `updated_at` history). Current student row highlighted "(إنت)". Top 3 get gold/silver/
    bronze rank chips.

## 5. Question bank

Design: `Admin-Bank.dc.html`.

- New tables:
  - `bank_questions`: academy_id, lesson_id (FK lessons), track, question_type
    (`mcq | numeric`), prompt_text, image_file_id, difficulty (`easy|medium|hard`),
    explanation_text, explanation_image_file_id, source_kind (`basic | real_exam`),
    source_label (e.g. "EST يناير 2025"), source_number (question number in the real exam),
    is_archived, created_by, timestamps.
  - `bank_choices`: question_id, label A–D, text, is_correct.
  - `numeric` answers (SAT grid-in) are phase 8: add `accepted_answers` JSON now, unused.
- Lesson = topic. Every bank question belongs to one lesson of the track's basics course.
- Ways to add questions:
  1. One by one (form, paste an image with Ctrl+V).
  2. **Bulk images + answer key**: pick lesson + difficulty, upload/paste N images, type a key
     like `ABDCA…`; reuse `services/answer_key.parse_answer_key`; live preview of parsed letters;
     count must equal the number of images.
  3. **Excel import** with a downloadable template (question, A, B, C, D, correct, lesson,
     difficulty, explanation).
- Bank screen: lessons list with counts, filters (difficulty, real exam, numeric), cards with
  edit / delete / ⭐ "اعمليه تحدي الأسبوع".

## 6. Exams

### 6.1 Basics exam (quiz) builder
Design: `Admin-Builder.dc.html`.
- `exams.kind`: `basic | mock | practice | challenge`.
- `exams.blueprint` JSONB: `{ "total": 20, "lessons": [{ "lesson_id": 1, "percent": 50 }, …],
  "difficulty": { "easy": 30, "medium": 50, "hard": 20 } | null }`.
- Teacher picks lessons, total questions and a **percentage** per lesson (percent only).
  Sum must be 100. Counts are rounded by largest remainder. Warn when a lesson has too few
  questions in the bank.
- "اسحب الأسئلة" draws randomly from the bank, preferring questions not used before in the
  same group, and **copies** them into `exam_questions` (add `bank_question_id`, `lesson_id`,
  `explanation_text`, `explanation_image_file_id`). Copying keeps the existing attempt,
  autosave, timer and grading code working.
- Preview step: replace any single question with another from the same lesson.
- **Same questions for every student.**

### 6.2 Mock exams (advanced)
- Templates: `est1_math` = 50 questions, one module, duration from settings
  (`est_mock_minutes`, ask the teacher; default 70) and `sat_math` (phase 8: 2 modules × 22
  questions × 35 minutes, needs exam sections).
- Create a mock: choose template, source label ("EST يناير 2025"), upload the real exam's
  question images (or a PDF split into pages), paste the 50-letter key, then tag each question
  with a lesson (allow tagging a range, e.g. Q1–Q5 → lesson X). Option "احفظ في البنك"
  saves them as `real_exam` bank questions.
- **Scaled score** = `correct × 10 + 300` (max 800). Store multiplier and base in settings.
- Hide reading passages (`exam_passages`) in the UI; keep the tables.

### 6.3 Taking an exam
Design: `Exam.dc.html`.
- Paper-like background, one question per screen, timer pill, question bead strip
  (answered / current / flagged), "راجعه بعدين" flag, strike-out per choice (client only),
  prev/next. Keep server timer, autosave and violation lock.
- Reference sheet button (image uploaded in settings). No calculator (Desmos was dropped,
  see DECISIONS.md).
- After the deadline the exam is locked (QUESTIONS 3). The admin's exam page, «المحاولات», lists
  «اللي فاتهم الامتحان» (it was for them, they never tried it) with «افتحي الامتحان للطالب ده
  تاني»: a granted try that starts the normal timer when the student presses «ابدأ», and a ready
  wa.me message to tell them (PHASE-R R6).

### 6.4 Results (shown right after submit, with correct answers)
Design: v2 `Exams.dc.html` (`start="report"`); PHASE-R R6 and D9 (this section was updated to match).
- New endpoint `GET /api/v1/me/attempts/{id}/report` (and admin version for any student).
- One page, in order: the paper (exam, date, a line for her by level, time used, rank and average
  in her group, the big number with its level chip «متفوق» ≥ 80 / «ماشي كويس» 50–79 / «محتاج
  مراجعة» < 50, share button) → a mock's scaled-score block → «أهم الملاحظات» (strongest part,
  weakest part, skipped questions) → banner "N أسئلة غلطت فيهم اتضافوا لأخطائي" → «صح وغلط» (one
  segmented bar + the three counts) with «بالصعوبة» → «مستواك في أجزاء الدرس» (a bar per lesson /
  topic: green ≥ 80, amber 50–79, red < 50) → «راجع إجاباتك»: every question with its lesson, level,
  her answer, the right one and the result; the explanation under each one that wasn't right, the
  question itself under «شوف السؤال». No button leads to another page to see the rest.
- Rank and group average: her group's members, each by their best graded attempt on this exam;
  shown only when the group has two or more. Time used: from start to hand-in (or the deadline).
- Mock: big number is the scaled score `/ 800`, and the block under the paper shows where it sits
  on the scale and the formula. Basics: big number is the percentage, no scaled score.

## 7. "أخطائي" (mistakes bank)

Design: `Student-Mistakes.dc.html`.
- Table `student_mistakes(user_id, bank_question_id, lesson_id, first_attempt_id,
  correct_streak, resolved_at)`.
- On grading any basic/mock attempt: every wrong or skipped question that has a
  `bank_question_id` is upserted (streak reset to 0).
- Student builds a review quiz: choose lessons + number of questions → creates a personal
  `practice` exam (owner = student, not visible in admin lists, no points).
- A correct answer in practice adds 1 to the streak; **streak 2 → resolved** and it leaves the
  list. Show resolved/remaining counters.

## 8. Goal and countdown

On the student dashboard (design "هدفي").
- Table `student_goals(user_id, exam_date, target_score)`; student edits with a pencil.
- Shows days left, target, current level = latest mock scaled score (advanced stage). In
  basics show "مستواك هيتحسب بعد أول موك في الأدفانسد".

## 9. Weekly challenge

- Table `challenges(id, academy_id, bank_question_id, group_id nullable, starts_at, ends_at)`.
  Admin creates it from the ⭐ in the bank (choose group(s) and week).
- Student card "تحدي الأسبوع": the question, time left, "حل التحدي" (one attempt), how many
  solved it, first 3 correct solvers shown to the group. **No automatic points.**

## 10. Attendance (fully online, automatic)

Design: `Admin-Attendance.dc.html`, `Student-Live.dc.html`.
- Students join the live session only through the platform (existing
  `POST /me/live-sessions/{id}/join`, which records `joined_at` and returns `join_url`).
- Rules: joined before `starts_at + late_threshold_minutes` → **present**; after → **late**;
  session ended without joining → **absent** (scheduler job finalizes sessions after `ends_at`).
  `late_threshold_minutes` already exists in settings (default 10): change the default to **15**. The late cutoff logic is in `live_sessions.join_session`. **Excused** is set only by the admin
  pencil.
- Remove any QR / check-in code / center attendance.
- Admin page: live roster updating (poll every 15 s): joined time, status badge, pencil
  override, WhatsApp button on late/absent rows, "محتاجين متابعة" list (2 absences in a row,
  4+ lates this month). The "time in session" bar in the design needs provider webhooks:
  skip it for now and show only the join time.
- Student live page: next session with countdown before it starts, pulsing "ادخل الحصة"
  when it is live (button opens `join_open_minutes_before` = 10 min before), week strip,
  my attendance summary, past sessions with my status and a link to the recording.

## 11. WhatsApp (no automatic messages)

- Nothing is ever sent automatically. Every message is a button that opens
  `https://wa.me/<phone>?text=<url-encoded message>` in a new tab with the chat and the
  message ready; the assistant presses send in WhatsApp.
- Phone normalisation (Egypt): `01xxxxxxxxx` → `201xxxxxxxxx`; strip spaces and `+`.
- Templates in `frontend/src/lib/whatsapp.ts` (later editable in settings): absent, late,
  student credentials (code, temp password, platform link), parent portal invite,
  monthly report (summary + report link), general note.
- Buttons appear in: attendance rows, "محتاجين متابعة", add-student (student / parent),
  student profile header, reports (per parent).

## 12. Roles: admin, assistant, parent

> **Replaced in part by §16 (D11, D12):** parents log in on their own page with the child's code + their phone,
> no password and no generated code.

- Primary admin = Dr. Soad (`admin_profiles.is_primary`). Assistants = other admin accounts:
  can manage students, groups, attendance, points, bank, exams, reports, WhatsApp buttons;
  cannot change Appearance/Settings or manage admin accounts.
- **Parent portal** (design v2 `Parent.dc.html`, mobile first, route group `(parent)`):
  - `UserRole.parent`; table `parent_links(parent_user_id, student_user_id)`; one parent can
    have several children (child switcher).
  - Login on `/parent/login` with the child's code + the guardian phone saved on that student (§16 D11),
    no password; the account and the link are made on the first login. The portal switch on the student
    file turns it on or off; changing the guardian phone unlinks. «+ ابن تاني» adds a child whose guardian
    phone is the same (§16 D12).
  - Read-only, strictly scoped to linked students: stage journey, absence alert card,
    attendance this month, current average and rank, last exams, strong / needs-review lessons,
    teacher notes with `visible_to_parent = true`, monthly report PDF, subscription status.
  - Teacher notes: table `student_notes(user_id, body, visible_to_parent, created_by,
    created_at)`.

## 13. Other screens

> **Replaced in part by §16 (D6–D9, D13–D15):** lessons, exams, students and groups follow `design/v2/`.

- **Landing page** (`Main.dc.html`): copy exactly as in the design. Student results section
  stays as placeholders until the teacher sends real names and scores. WhatsApp number from
  settings.
- **Student home** (`Student-Home.dc.html`): stage journey hero with Dr. Soad tip bubble,
  points + stickers, leaderboard, next quiz/mock, average, needs-review, latest results,
  continue lesson, next live session, goal, weekly challenge. Dock navigation at the bottom:
  الرئيسية، الدروس، اللايف، الامتحانات، أخطائي، تحليلاتي، حسابي.
- **Lessons** (design v2 `Lessons.dc.html`, §16 D5–D7): one notebook per lesson with done / watching /
  not started; the lesson page plays the video inside the page with the platform's player and a **moving
  watermark of the student code and name** (anti-leak). A lesson counts as watched from the player's own
  progress (the client cannot mark it done), and the first watch earns points. Materials sit in one small
  row; there is no quiz button on the lesson page.
- **تحليلاتي** (`Analytics.dc.html`): per stage. Basics: average quiz points, quizzes done,
  lessons done, attendance, points + rank, quiz % trend, progress per section, lesson map.
  Advanced: average scaled, best mock, mocks done, attendance, points, scaled-score trend,
  my mocks, lesson performance in mocks.
- **Student profile for admin**: since Phase R the v2 student file (`design/v2/Main` `student`,
  DECISIONS R6-16): file tab + hero in the group's colours, six numbers, score against the group,
  every answer, every result, level per lesson by difficulty, eight weeks of practice, the last
  12 sessions, points ±10 and stickers, then points history, teacher notes, lessons.
- **Add student**: since Phase R the quick add (`design/v2/Main` `add` / `paste`, DECISIONS R6-15):
  group, then one by one with Enter, a pasted list checked line by line, or the Excel import;
  code + password shown once with a wa.me button and «تراجع». The form with every field
  (old design `design/old/Admin-AddStudent.dc.html`) stays behind «عايزة تكتبي كل بياناته؟».
- **Reports** (`Admin-Reports.dc.html`): group performance, attendance grid, parent monthly
  report (preview + per-parent WhatsApp button), exam results, subscriptions. Export Excel
  and PDF with the existing `excel_style.py` / `pdf_report.py` (Arabic font already there).
- **Announcements**: for every student, one stage (shown as «EST · بيزكس») or one group; never a
  course by name (PHASE-R R6, DECISIONS R6-25).
- **Settings**: بيانات المنصة، الحدود، النقط، حسابات الإدارة، سجل النشاط, plus the separate
  «المظهر» page. Copy says «الباسورد», as the design does (DECISIONS R6-26).

## 14. Phases

The original plan. Phase R (§16) changed parts of P1–P6 afterwards (no promote, no lanes, parent login by code +
phone); PROGRESS.md has what was built.

| Phase | Scope |
|---|---|
| P0 | Branding, fonts, theme presets + Appearance page, remove Talent strings, landing page |
| P1 | Tracks/stages, groups lanes + promote, per-group manual points, leaderboard, stickers, add-student form, student profile |
| P2 | Question bank + 3 ways to add questions |
| P3 | Basics exam builder, new exam UI, results report, "أخطائي" |
| P4 | Mock exams, scaled score, "تحليلاتي" |
| P5 | Automatic online attendance, student live page, lessons page with watermark, WhatsApp buttons everywhere |
| P6 | Assistant permissions, parent portal, teacher notes, reports |
| P7 | Goal + countdown, weekly challenge |
| P8 (later) | SAT two-module mocks, numeric (grid-in) questions, LaTeX in questions |

Definition of done for each phase: migrations up/down work on a copy of the DB, API has tests
for permissions (student can't read another student, parent only linked children, assistant
blocked from settings), screens match the design files on 1440 px and work on a 390 px phone,
RTL correct, no hard-coded brand strings.

## 15. Still to get from the teacher

- EST mock duration.
- Logo file, a higher-resolution photo, WhatsApp number, real student results for the landing.

## 16. Phase R

Owner review of 2026-12-22. The full brief is `docs/dr-soad/PHASE-R.md`, the designs are in
`docs/dr-soad/design/v2/`. **This section wins over every earlier section.** References to §R… below are to
the brief.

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

Not in Phase R: fixing Advanced mock exams, goal/countdown and the weekly challenge (§8, §9).
