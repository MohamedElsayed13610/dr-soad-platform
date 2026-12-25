# Foundation audit (Phase 1.2 / 1.3): before and after

Read-only audit of DS-000001 … DS-000015, every group, every exam and every live session, run twice on
the same data so the two columns compare like with like.

- **Data:** the local preview database's backup from 2026-12-23 15:24
  (`drsoad_preview-20261223-1524-right-before-0027.dump`), restored into a throwaway database
  (`drsoad_p1_after`). Nothing ran on `drsoad_preview` or on the hosted database.
- **Before:** the code at `049a3a9` (= origin `main` before this phase), schema 0026.
- **After:** the Phase 1 code (`P-F1 (1/7)` … `(6/7)`), migrations 0027 and 0028 applied to the copy,
  then `python -m app.cli.backfill_mistakes --apply` (81 mistakes for 2 students: DS-000005 52,
  DS-000008 29; a second run adds 0) and one pass of the auto-submit job (it handed in attempt 7,
  locked, whose time had ended).
- **How:** a script calls the same API the screens call (as the admin, each student and each parent)
  and compares what a screen would show with the number worked out straight from the tables. Each row:
  who, rule, page, what is shown, what is correct, and the cause (file / function).

## Result

| | Rows | ok | code problem | data problem | needs a decision |
|---|---|---|---|---|---|
| Before | 122 | 40 | **73** | 8 | 1 |
| After | 110 | 99 | **0** | 10 | 1 |

The after run has fewer rows because some problems no longer exist to be listed:

- **Rule 8, attempt 7 (DS-000005, exam 8):** it was locked with its time over and its card offered
  «كمّل الامتحان». The job handed it in with the answers she saved (status expired, no points), so
  there is no locked attempt or card left to list.
- **Rule 11, «متوسط الجروب» in the student file (10 students):** groups 2 and 3 each have one student
  with a counted try in the group's stage, so the file hides the group average (nobody to compare
  with) and shows her own stage average. Before, it showed 27 % / 71 %, averaged over every exam of any
  stage.
- **Rule 13, exams 1 and 5:** open, but no student can take them (no group in their stage). They are no
  longer counted or listed in «امتحانات مفتوحة»; the home shows one warning instead,
  «امتحانات مفتوحة محدش يقدر يحلها» (2).

Two after rows are new: the warning above, and DS-000008's «أخطائي» cards (rule 4), which exist now
that the backfill added her 29 mock mistakes (none carries the right answer).

## Data problems (nothing changed: each waits for your OK)

| # | Problem | Seen where | Proposed fix |
|---|---|---|---|
| D1 | Group 1 «SAT Saturday Group» has no stage | groups board («من غير مرحلة»), no stage label, no stage exams for its student | Pick its stage in the group's settings (SAT Basics or SAT Advanced) |
| D2 | Two courses are «SAT Math — Basics» (1 and 4) | «محتاجة مراجعة», stage lookups | QUESTIONS 6: keep course 4 (4 lessons, used by a group); course 1 has 1 lesson and no group (its one direct enrolment went with 0027). Move or delete that lesson, then course 1, only with your OK |
| D3 | DS-000002, DS-000003, DS-000015 are in no group | students list; they see no lessons or exams | Add each to a group, or leave them if they have stopped |
| D4 | Exams 7 and 8 are both «EST يناير 2025» | exams list, the student's exam cards | Rename one (e.g. «EST يناير 2025 (2)») |
| D5 | Draft exam 12 is named «مكةيسةمك» | exams list | Rename it, or delete the draft (only with your OK) |
| D6 | Groups 2 and 3 are named «EST بيزكس · السبت / الأحد» but their stage is Advanced | everywhere the name shows (the stage label beside it now says أدفانسد) | Rename them «EST أدفانسد · السبت / الأحد», or set their stage back to Basics |
| D7 | Group 5 «EST أدفانسد · الجمعة» has no Basics review grant (every other Advanced group got one when its stage was set, D5) | DS-000012 sees no Basics lessons as «مراجعة»; her Basics count is 0 of 0 | Open the group's settings and save its stage once (that adds the Basics lessons as review) |
| D8 | Session 1 «حصة البيزكس: Systems» (EST Basics, 18 Dec) has «غايب» for the 9 students of groups 2 and 3, now Advanced | their attendance under Basics | If groups 2 and 3 were Basics on 18 Dec the marks are right and stay (they now show under «البيزكس», not in the home's Advanced rate). If not, clear those marks |
| D9 | Exams 13 and 14 are both «Lesson 1» | exams list | Not a problem: DS-000005's own practice quizzes from «أخطائي», named after the lesson. Listed so it isn't missed |

## Needs your decision: excused in the attendance rate (rule 10)

Today «بعذر» counts as absent in the rate: the rate is (present + late) ÷ (every marked session,
excused included). Example, DS-000014: **67 %** now; **80 %** if excused sessions are left out of the
rate. The cards now show excused separately either way.

## Every row

| Rule | Student / group | Page | Before (shown) | After (shown) | Correct | Cause (file / function) | Before → after |
|---|---|---|---|---|---|---|---|
| 1 | group 1 «SAT Saturday Group» (no stage, 1 students) | group card / students list / student file chip | name only | name only | name + its own stage label | components/objects/group-box.tsx, students/page.tsx, students/[id]/page.tsx: no stage label | code → data |
| 1 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group card / students list / student file chip | name only | EST بيزكس · السبت + «EST · advanced» | EST بيزكس · السبت + «EST · advanced» | components/objects/group-box.tsx, students/page.tsx, students/[id]/page.tsx: no stage label | code → ok |
| 1 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group card / students list / student file chip | name only | EST بيزكس · الأحد + «EST · advanced» | EST بيزكس · الأحد + «EST · advanced» | components/objects/group-box.tsx, students/page.tsx, students/[id]/page.tsx: no stage label | code → ok |
| 1 | group 4 «SAT بيزكس» (SAT basics, 0 students) | group card / students list / student file chip | name only | SAT بيزكس + «SAT · basics» | SAT بيزكس + «SAT · basics» | components/objects/group-box.tsx, students/page.tsx, students/[id]/page.tsx: no stage label | code → ok |
| 1 | group 5 «EST أدفانسد · الجمعة» (EST advanced, 1 students) | group card / students list / student file chip | name only | EST أدفانسد · الجمعة + «EST · advanced» | EST أدفانسد · الجمعة + «EST · advanced» | components/objects/group-box.tsx, students/page.tsx, students/[id]/page.tsx: no stage label | code → ok |
| 2 | DS-000004 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000005 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000006 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000007 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000008 (EST بيزكس · الأحد; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000009 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000010 (EST بيزكس · الأحد; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000011 (EST بيزكس · الأحد; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000012 (EST أدفانسد · الجمعة; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 4 | 4 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | ok → ok |
| 2 | DS-000013 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | DS-000014 (EST بيزكس · السبت; EST advanced) | /dashboard hero «حلّيت X من Y» | 4 | 3 | 3 | services/group_points.py student_points_card: counts every published scored exam of the course, no exams.group_id or kind filter | code → ok |
| 2 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group card «من Y» | 4 | 3 | 3 | services/group_stats.py exams_total: no exams.group_id or kind filter | code → ok |
| 2 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group card «من Y» | 4 | 3 | 3 | services/group_stats.py exams_total: no exams.group_id or kind filter | code → ok |
| 2 | group 5 «EST أدفانسد · الجمعة» (EST advanced, 1 students) | group card «من Y» | 4 | 4 | 4 | services/group_stats.py exams_total: no exams.group_id or kind filter | ok → ok |
| 3 | DS-000001 (SAT Saturday Group; no stage) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000002 (no group; no stage) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000003 (no group; no stage) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000004 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000005 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 8 | 110 | 110 questions (110 wrong/skipped answers in 4 quizzes/mocks) | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | code → ok |
| 3 | DS-000006 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000007 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000008 (EST بيزكس · الأحد; EST advanced) | «أخطائي» open + resolved | 0 | 29 | 29 questions (29 wrong/skipped answers in 2 quizzes/mocks) | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | code → ok |
| 3 | DS-000009 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000010 (EST بيزكس · الأحد; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000011 (EST بيزكس · الأحد; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000012 (EST أدفانسد · الجمعة; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000013 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000014 (EST بيزكس · السبت; EST advanced) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 3 | DS-000015 (no group; no stage) | «أخطائي» open + resolved | 0 | 0 | 0 | services/mistakes_track.py _add_missed: only questions linked to the bank; mock questions are linked only after «احفظ في البنك» | ok → ok |
| 4 | DS-000005 (EST بيزكس · السبت; EST advanced) | «أخطائي» cards | 6 of 6 open cards carry correct_label | 0 of 108 open cards carry correct_label | 0 | schemas/mistakes.py MistakeItem.correct_label, services/mistakes.py; (student)/mistakes/page.tsx shows «الصح» | code → ok |
| 5 | DS-000005 (EST بيزكس · السبت; EST advanced) | /analytics (basics) «أقوى» | Lesson 2 0% | none under 50% | none under 50% | lib/analytics.ts topAndLow: top half with no 50% floor | code → ok |
| 5 | DS-000005 (EST بيزكس · السبت; EST advanced) | /analytics (advanced) «أقوى» | Lesson 1 0%, Lesson 2 0% | none under 50% | none under 50% | lib/analytics.ts topAndLow: top half with no 50% floor | code → ok |
| 5 | DS-000005 (EST بيزكس · السبت; EST advanced) | admin student file note «أقوى درس» | Lesson 1 11% | no «أقوى» | no «أقوى» | lib/student-file.ts fileNote: strongest = first after sorting, no floor | code → ok |
| 5 | DS-000005 (EST بيزكس · السبت; EST advanced) | report attempt 6 «أقوى جزء» | Lesson 2 33% | no «أقوى جزء» under 50% | no «أقوى جزء» under 50% | lib/report.ts reportNotes: strong when percent > 0 | code → ok |
| 5 | DS-000008 (EST بيزكس · الأحد; EST advanced) | /analytics (advanced) «أقوى» | none under 50% | none under 50% | none under 50% | lib/analytics.ts topAndLow: top half with no 50% floor | ok → ok |
| 5 | DS-000008 (EST بيزكس · الأحد; EST advanced) | admin student file note «أقوى درس» | Lesson 1 100% | Lesson 1 100% | Lesson 1 100% | lib/student-file.ts fileNote: strongest = first after sorting, no floor | ok → ok |
| 5 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group page note «في الصدارة» | يوسف في الصدارة بـ 0% | لسه محدش وصل لـ 50%. | no praise under 50% | lib/group-file.ts groupNote: no zero check | code → ok |
| 5 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group page note «في الصدارة» | كريم في الصدارة بـ 71% | كريم في الصدارة بـ 71% | كريم في الصدارة بـ 71% | lib/group-file.ts groupNote: no zero check | ok → ok |
| 6 | DS-000004 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000005 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (1 of 6 Basics lessons complete) | not shown (1 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000006 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000007 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000008 (EST بيزكس · الأحد; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000009 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000010 (EST بيزكس · الأحد; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000011 (EST بيزكس · الأحد; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000012 (EST أدفانسد · الجمعة; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 0 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → data |
| 6 | DS-000013 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 6 | DS-000014 (EST بيزكس · السبت; EST advanced) | /dashboard hero tick on البيزكس, analytics «خلصت البيزكس» | shown (stage is Advanced) | not shown (0 of 6 Basics lessons complete) | not shown (0 of 6 Basics lessons complete) | components/student-home/stage-hero.tsx:62 (tick from stage), lib/analytics.ts sideNote | code → ok |
| 7 | DS-000004 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000005 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | Lesson 3 | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | code → ok |
| 7 | DS-000006 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000007 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000008 (EST بيزكس · الأحد; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000009 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000010 (EST بيزكس · الأحد; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000011 (EST بيزكس · الأحد; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000013 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 7 | DS-000014 (EST بيزكس · السبت; EST advanced) | /lessons cards «اتشاف 100%» on a lesson with no video | none | none | none | services/lessons.py _card: done = first_completed_at, no video check; migrated completions (0023) | ok → ok |
| 8 | DS-000005 (EST بيزكس · السبت; EST advanced) | /exams card «EST يناير 2025» (exam 8) | status in_progress, CTA «كمّل الامتحان» | — (gone: see note) | locked: shows why, no continue; submitted with saved answers once its time ends | jobs/auto_submit.py skips locked; services/student_exams.py _student_status; lib/student-exams.ts paperView | code → gone |
| 8 | admin | where she sees locked attempts | per exam only (attempts tab filter «مقفولة») | no locked attempts left | a clear way to the locked attempts, with unlock | no academy-wide list; admin_dashboard._needs has no locked entry | code → ok |
| 8 | attempt 7 (DS-000005, exam 8) | attempt status | locked, time ended | — (gone: see note) | submitted with the saved answers | jobs/auto_submit.py picks in_progress only (locked left for the admin, Q5) | code → gone |
| 9 | exam 1 «Quiz · Quadratics» | admin exams list «حلّوه» | 1 | 1 | 1 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 9 | exam 10 «EST مارس 2025» | admin exams list «حلّوه» | 0 | 0 | 0 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 9 | exam 12 «مكةيسةمك» | admin exams list «حلّوه» | 0 | 0 | 0 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 9 | exam 5 «Quiz · Linear Equations» | admin exams list «حلّوه» | 1 | 1 | 1 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 9 | exam 7 «EST يناير 2025» | admin exams list «حلّوه» | 0 | 0 | 0 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 9 | exam 8 «EST يناير 2025» | admin exams list «حلّوه» | 2 | 2 | 2 | services/exams.py list: attempts_count counts every attempt row (any status) | code → ok |
| 9 | exam 9 «EST يونيو 2025» | admin exams list «حلّوه» | 2 | 2 | 2 | services/exams.py list: attempts_count counts every attempt row (any status) | ok → ok |
| 10 | DS-000004 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 33% (no stage label) | file: 33% «كل المراحل» + advanced 40% of 5, basics 0% of 1; home: 40% «في advanced» | file: 33% «كل المراحل» + advanced 40% of 5, basics 0% of 1; home: 40% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000005 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 83% (no stage label) | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000006 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 83% (no stage label) | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000007 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 83% (no stage label) | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | file: 83% «كل المراحل» + advanced 100% of 5, basics 0% of 1; home: 100% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000008 (EST بيزكس · الأحد; EST advanced) | student file / home «الحضور» | 0% (no stage label) | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000009 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 67% (no stage label) | file: 67% «كل المراحل» + advanced 80% of 5, basics 0% of 1; home: 80% «في advanced» | file: 67% «كل المراحل» + advanced 80% of 5, basics 0% of 1; home: 80% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000010 (EST بيزكس · الأحد; EST advanced) | student file / home «الحضور» | 0% (no stage label) | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000011 (EST بيزكس · الأحد; EST advanced) | student file / home «الحضور» | 0% (no stage label) | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | file: 0% «كل المراحل» + advanced 0% of 1, basics 0% of 1; home: 0% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000014 (EST بيزكس · السبت; EST advanced) | student file / home «الحضور» | 67% (no stage label) | file: 67% «كل المراحل» + advanced 80% of 5, basics 0% of 1; home: 80% «في advanced» | file: 67% «كل المراحل» + advanced 80% of 5, basics 0% of 1; home: 80% «في advanced» | services/student_overview.py: by_stage computed but never shown (components/students/file-blocks.tsx); live_sessions._rate | code → ok |
| 10 | DS-000014 (EST بيزكس · السبت; EST advanced) | attendance rate with excused | 67% (excused counted as absent) | 67% (excused counted as absent) | 80% if excused is left out | live_sessions._rate: total includes excused | decision → decision |
| 10 | session 1 «حصة البيزكس: Systems» 2026-12-18 | admin live card | 10 طالب · 0 + 0 + 9 | 10 طالب · 0 + 0 + 9 + 0 بعذر + 1 لسه | 0 + 0 + 9 + 0 excused + 1 unmarked = 10 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 2 «Linear Equations» 2026-12-08 | admin live card | 7 طالب · 5 + 1 + 0 | 7 طالب · 5 + 1 + 0 + 0 بعذر + 1 لسه | 5 + 1 + 0 + 0 excused + 1 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 3 «Inequalities» 2026-12-12 | admin live card | 7 طالب · 5 + 1 + 0 | 7 طالب · 5 + 1 + 0 + 0 بعذر + 1 لسه | 5 + 1 + 0 + 0 excused + 1 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 4 «Functions» 2026-12-15 | admin live card | 7 طالب · 4 + 1 + 1 | 7 طالب · 4 + 1 + 1 + 0 بعذر + 1 لسه | 4 + 1 + 1 + 0 excused + 1 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 5 «Quadratics» 2026-12-19 | admin live card | 7 طالب · 4 + 1 + 1 | 7 طالب · 4 + 1 + 1 + 0 بعذر + 1 لسه | 4 + 1 + 1 + 0 excused + 1 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 6 «Systems of Equations» 2026-12-22 | admin live card | 7 طالب · 2 + 1 + 2 | 7 طالب · 2 + 1 + 2 + 1 بعذر + 1 لسه | 2 + 1 + 2 + 1 excused + 1 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 7 «Inequalities» 2026-12-24 | admin live card | 7 طالب · 0 + 0 + 0 | 7 طالب · 0 + 0 + 0 + 0 بعذر + 7 لسه | 0 + 0 + 0 + 0 excused + 7 unmarked = 7 | app/admin/live/page.tsx:217 shows present/late/absent only | code → ok |
| 10 | session 8 «Word Problems» 2026-12-22 | admin live card | 3 طالب · 0 + 0 + 3 | 3 طالب · 0 + 0 + 3 + 0 بعذر + 0 لسه | 0 + 0 + 3 + 0 excused + 0 unmarked = 3 | app/admin/live/page.tsx:217 shows present/late/absent only | ok → ok |
| 11 | DS-000004 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000005 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000006 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000007 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000008 (EST بيزكس · الأحد; EST advanced) | student file «متوسط الجروب» | 71 | — (gone: see note) | one definition (group page shows 71) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | ok → gone |
| 11 | DS-000009 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000010 (EST بيزكس · الأحد; EST advanced) | student file «متوسط الجروب» | 71 | — (gone: see note) | one definition (group page shows 71) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | ok → gone |
| 11 | DS-000011 (EST بيزكس · الأحد; EST advanced) | student file «متوسط الجروب» | 71 | — (gone: see note) | one definition (group page shows 71) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | ok → gone |
| 11 | DS-000013 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | DS-000014 (EST بيزكس · السبت; EST advanced) | student file «متوسط الجروب» | 27 | — (gone: see note) | one definition (group page shows 0) | student_overview.py:154-161 averages every exam of any stage; lib/group-file.ts groupAverage uses the group's stage only | code → gone |
| 11 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group page vs group card average | page 0%, card 0.0% | page 0%, card 0.0% | one definition | lib/group-file.ts groupAverage (mean of members) vs group_stats.py (pooled attempts) | ok → ok |
| 11 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group page vs group card average | page 71%, card 71.0% | page 71%, card 71.0% | one definition | lib/group-file.ts groupAverage (mean of members) vs group_stats.py (pooled attempts) | ok → ok |
| 12 | group 1 «SAT Saturday Group» (no stage, 1 students) | group page «محتاجين متابعة» | 1 من 1, list shows 1 | 0 من 1, list shows 0; 1 with no exams apart | 0 من 1, list shows 0; 1 with no exams apart | lib/group-file.ts whyNeeded (no exams = needed); group-file-blocks.tsx slice(0, 4) | code → ok |
| 12 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group page «محتاجين متابعة» | 7 من 7, list shows 4 | 2 من 7, list shows 2; 6 with no exams apart | 2 من 7, list shows 2; 6 with no exams apart | lib/group-file.ts whyNeeded (no exams = needed); group-file-blocks.tsx slice(0, 4) | code → ok |
| 12 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group page «محتاجين متابعة» | 3 من 3, list shows 3 | 3 من 3, list shows 3; 2 with no exams apart | 3 من 3, list shows 3; 2 with no exams apart | lib/group-file.ts whyNeeded (no exams = needed); group-file-blocks.tsx slice(0, 4) | code → ok |
| 12 | group 5 «EST أدفانسد · الجمعة» (EST advanced, 1 students) | group page «محتاجين متابعة» | 1 من 1, list shows 1 | 0 من 1, list shows 0; 1 with no exams apart | 0 من 1, list shows 0; 1 with no exams apart | lib/group-file.ts whyNeeded (no exams = needed); group-file-blocks.tsx slice(0, 4) | code → ok |
| 13 | admin home | «N امتحانات مفتوحة» | 5 | 3 | 3 | lib/admin-home.ts homeTitle uses open_exams.length; admin_dashboard._open_exams keeps eligible = 0 | code → ok |
| 13 | admin home | open exam «Quiz · Quadratics» (exam 1) | listed, «سلّموا ...» | — (gone: see note) | not counted: nobody can take it (eligible 0) | admin_dashboard._open_exams | code → gone |
| 13 | admin home | open exam «Quiz · Linear Equations» (exam 5) | listed, «سلّموا ...» | — (gone: see note) | not counted: nobody can take it (eligible 0) | admin_dashboard._open_exams | code → gone |
| 14 | group 2 «EST بيزكس · السبت» (EST advanced, 7 students) | group card «حلّوا X من Y» vs % | 0 / 4 · 4% | 0 / 3 · 0% | fraction and % that agree | group_stats.py: progress_done rounded, percent from the unrounded value | code → ok |
| 14 | group 3 «EST بيزكس · الأحد» (EST advanced, 3 students) | group card «حلّوا X من Y» vs % | 1 / 4 · 17% | 1 / 3 · 33% | fraction and % that agree | group_stats.py: progress_done rounded, percent from the unrounded value | code → ok |
| 14 | group 5 «EST أدفانسد · الجمعة» (EST advanced, 1 students) | group card «حلّوا X من Y» vs % | 0 / 4 · 0% | 0 / 4 · 0% | fraction and % that agree | group_stats.py: progress_done rounded, percent from the unrounded value | ok → ok |
| data | DS-000002 | students | no group | no group | a group | demo data | data → data |
| data | DS-000003 | students | no group | no group | a group | demo data | data → data |
| data | DS-000015 | students | no group | no group | a group | demo data | data → data |
| data | courses 1 «SAT Math — Basics», 4 «SAT Math — Basics» | /lessons «محتاجة مراجعة» | SAT basics exists 2 times | SAT basics exists 2 times | one course per stage | demo data | data → data |
| data | exam 12 | exams list | draft named «مكةيسةمك» | draft named «مكةيسةمك» | a real name | demo data | data → data |
| data | exams 13, 14 | exams list | two exams named «Lesson 1» | two exams named «Lesson 1» | distinct names | demo data | data → data |
| data | exams 7, 8 | exams list | two exams named «EST يناير 2025» | two exams named «EST يناير 2025» | distinct names | demo data | data → data |
| data | group 1 «SAT Saturday Group» (no stage, 1 students) | groups board | no stage | no stage | a stage (Basics or Advanced) | student_groups.course_id is empty | data → data |
| 4 | DS-000008 (EST بيزكس · الأحد; EST advanced) | «أخطائي» cards | — (new row) | 0 of 29 open cards carry correct_label | 0 | schemas/mistakes.py MistakeItem.correct_label, services/mistakes.py; (student)/mistakes/page.tsx shows «الصح» | new → ok |
| 13 | admin home | open exams nobody can take | — (new row) | warning «امتحانات مفتوحة محدش يقدر يحلها» (2) | warning «امتحانات مفتوحة محدش يقدر يحلها» (2) | admin_dashboard._needs exams_nobody | new → ok |
