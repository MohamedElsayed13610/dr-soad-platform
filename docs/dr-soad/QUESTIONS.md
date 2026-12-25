# Questions for the owner

Only things that really need you. Everything else is decided and logged in `DECISIONS.md`.

## Still to get from the teacher (SPEC §15)
- EST mock duration (default 70 min is used).
- Logo file and a higher-resolution photo (the cutout in `reference/` is 430 px wide).
- WhatsApp number for the landing page and the wa.me buttons (Settings → WhatsApp link).
- Real student results for the landing page (placeholders for now).

## Answered 2026-12-23 (the owner's words, passed on by the other working session)
- **1** point values «تمام», **3** locked until the admin reopens «آه», **4** sticker thresholds «نسيبها», **5** the
  lesson materials row «تفضل», **10** the parent home wording «تمام»: all kept as they are.
- **12** «تفضل ظاهرة كتدريب بس من غير نقط»: done (DECISIONS Q-1).
- **6** «آه بعد ما تتأكد إن رقم 1 مفيهوش دروس أو امتحانات أو مجموعات مربوطة بيه». Checked read-only in the preview
  data: course 1 has 1 section with 1 lesson («Linear Equations», no video, the old `is_preview` flag set) and the
  1 old direct enrolment (DS-000001). Nothing else points at it: no exams or attempts, no group or group grant, no
  live session, announcement, materials, watches, bank or exam questions, mistakes. The condition is not met, so
  course 1 stays. **Remove that lesson first, or keep the course?**
- **7, 8, 11** drop `enrollments`, `lesson_progress`, `lessons.is_preview` «آه بعد نسخة احتياطية من الداتابيز», and
  **9** clear the 4 parent passwords «آه». The backup is taken and checked: `drsoad_preview-20261223-1408-before-q-drops.dump` in
  `projects/dr-soad-backups/` (outside the repo), restored into a scratch database with the same 40 tables and row
  counts (one more scheduler `job_runs` row was written after the dump). **Done** after your «ok» (DECISIONS Q-2):
  migration 0027 dropped the two tables and the column and left no parent with a usable password (the 5 accounts
  and their links stay). Applied to the preview data right after a second backup,
  `drsoad_preview-20261223-1524-right-before-0027.dump`.

## Open questions
### Phase R (default used until you answer)
1. **Point values:** on time 20, late 10, absent 0, first lesson watch 20, quiz max 50, mock max 100. OK?
   Dr. Soad can change them herself on الإعدادات → «النقط» (0 switches one off; absence can also be a deduction).
2. **Zoom (R2.1):** the teacher must create the Server-to-Server OAuth app and give the three values
   (`ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`; steps in docs/DEPLOYMENT.md §14). Until then
   lessons keep their plain Zoom links (open in a new tab, never counted). **How long does her Zoom account keep
   cloud recordings?** If they are deleted after a period, lessons lose their video; uploading the file to the
   platform's storage would then be needed as a fallback. Also wanted: one real recording link, to try the whole
   path once the app exists.
   *History:* earlier the other working session relayed "points when a Zoom recording is first opened, 10 points".
   The updated brief (2026-12-22) replaced that: recordings play in the page and count by the watch heartbeat like
   any tracked video; a Zoom link not matched to a recording never counts (R2.16). Built that way (DECISIONS R2-4).
3. **Exam after its deadline:** locked until the admin reopens it. OK?
4. **Sticker thresholds** (250 / 500 / 1000 / 1500 / 2000) were set for manual points; are they too easy with automatic ones?
   Kept as they are for now. A rough week (2 sessions on time, 3 lessons, 1 quiz at 80 %) is 40 + 60 + 40 = 140 points.
5. **Lesson materials** on the lesson page (R2.10): shown as one small row. Hide them completely?
10. **Parent home wording** (R4): under the average the design shows «متفوقة» and «محتاج متابعة». The platform doesn't
   store boy / girl, so it says «متفوق» (from the "mastered" mark), «كويس» (the middle) and «محتاج متابعة». OK?

### [ASK] Nothing below is deleted or merged until you say yes
6. **Two courses for the same stage** (local preview data only): SAT Basics is course 1 (1 lesson, no group, 1 direct
   enrolment) and course 4 (4 lessons, used by the group "SAT بيزكس"). Suggested: keep 4, delete 1.
7. **`enrollments`** (direct student → course): 1 row in the preview data (DS-000001 → course 1). That student is in a
   group, but the group ("SAT Saturday Group") has no course, so they lose lessons until it gets a track and stage.
   Check run in R1 (`python -m app.cli.check_direct_enrolments`): **0** students have a direct enrolment and no group.
   Since R1 nothing writes the table; the only reader left is the student delete preview, which counts the rows the
   delete would take with it. Suggested: drop it in R7.
8. **`lesson_progress`**: replaced by `lesson_watch` in R2. Drop it in R7?
9. **Existing parent accounts** (old phone + password login): kept as they are; since R4 their passwords are never used (a
   parent logs in with a child's code + the phone, and gets the same account back). Clear the passwords, or delete
   parent accounts nobody has used, in R7?
11. **R7 clean-up: tables and columns nothing uses any more** (row counts from the local preview data,
   2026-12-23). **Answered and done:** migration 0027 (DECISIONS Q-2).

   | Table / column | Rows | Used by | Suggested |
   |---|---|---|---|
   | `enrollments` | 1 | the student delete preview only (counts it) | drop the table (item 7) |
   | `lesson_progress` | 2 | nothing since R2 (`lesson_watch` replaced it) | drop the table (item 8) |
   | `lessons.is_preview` | 1 lesson set | nothing since R7 (the «تعريفي» badge and its API field are gone) | drop the column |
   | `users.password_hash` / `must_change_password` for parents | 4 parents, all with a hash, none forced to change | nothing since R4 | the columns serve students and admins too, so they stay; clear the 4 parent hashes (item 9) |
12. **Basics quizzes for a student in Advanced** (found in the R7 click-through): since R1 an Advanced student keeps
   the Basics stage for review (§16 D5 names only the lessons, read-only «مراجعة»), so the Basics quizzes still show
   under «الحالية» and can be taken (a first attempt earns points), and the home card can offer one as the next
   exam. Kept as it is; the card now calls it «الكويز الجاي», never «الموك الجاي» (DECISIONS R7-6). Hide the Basics
   quizzes once a student is in Advanced, or keep them as practice? **Answered:** practice, no points (above).
13. **Excused in the attendance rate** (foundation rule 10): today «بعذر» counts as absent (the rate is present + late
   over every marked session). DS-000014: 67 % now, 80 % if excused sessions are left out. Keep it, or leave excused
   out of the rate?
14. **Foundation data and the mistakes fill-in** (`AUDIT-F1.md`): the data problems D1–D9 each have a proposed fix and
   wait for an OK; nothing was changed. Migration 0028 adds columns only; filling in the mistakes of tries handed in
   before it is a separate command, run only with an OK: `python -m app.cli.backfill_mistakes` (shows what it would add)
   then `python -m app.cli.backfill_mistakes --apply` (on the copy: 81 mistakes for DS-000005 and DS-000008).
