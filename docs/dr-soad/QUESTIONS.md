# Questions for the owner

Only things that really need you. Everything else is decided and logged in `DECISIONS.md`.

## Still to get from the teacher (SPEC §15)
- EST mock duration (default 70 min is used).
- Logo file and a higher-resolution photo (the cutout in `reference/` is 430 px wide).
- WhatsApp number for the landing page and the wa.me buttons (Settings → WhatsApp link).
- Real student results for the landing page (placeholders for now).

## Open questions
### Phase R (default used until you answer)
1. **Point values:** on time 20, late 10, absent 0, first lesson watch 20, quiz max 50, mock max 100. OK?
2. **Where are the lesson videos hosted?** Only YouTube / Bunny / Cloudflare Stream can count a watch. YouTube is built first.
3. **Exam after its deadline:** locked until the admin reopens it. OK?
4. **Sticker thresholds** (250 / 500 / 1000 / 1500 / 2000) were set for manual points; are they too easy with automatic ones?
5. **Lesson materials** on the video-only page: shown as one small row. Hide them completely?

### [ASK] Nothing below is deleted or merged until you say yes
6. **Two courses for the same stage** (local preview data only): SAT Basics is course 1 (1 lesson, no group, 1 direct
   enrolment) and course 4 (4 lessons, used by the group "SAT بيزكس"). Suggested: keep 4, delete 1.
7. **`enrollments`** (direct student → course): 1 row in the preview data (DS-000001 → course 1). That student is in a
   group, but the group ("SAT Saturday Group") has no course, so they lose lessons until it gets a track and stage.
8. **`lesson_progress`**: replaced by `lesson_watch` in R2. Drop it in R7?
9. **Existing parent accounts** (old phone + password login): keep the rows, passwords unused after R4. Delete the passwords in R7?
