# Design v2 — real-object UI (folders, boxes, notebooks, exam papers)

Put this folder at `docs/dr-soad/design/v2/` in the repo. It **replaces** the older files in
`docs/dr-soad/design/` for the screens listed here. Screens not listed keep their old design file,
restyled with the v2 tokens (see the prompt, phase R5/R6).

Each `.dc.html` is one self-contained prototype: markup in `<x-dc>`, sample data and behaviour in the
`<script type="text/x-dc">` class (`renderVals()` returns every `{{value}}` the markup uses). Read the
markup for structure and exact inline styles, the `<style>` block for tokens, motion and the phone
rules (`@media (max-width:640px)`), and the script for states and copy. All numbers, names, phones,
addresses and lesson topics are **sample data**.

| File | `start` values | Screens |
|---|---|---|
| `Main.dc.html` (admin) | `students`, `groups`, `student`, `group`, `add`, `paste`, `move` | Students as folders · Groups as file boxes on two shelves · Student file · Group page (analytics + leaderboard) · Add one by one · Paste a list · Select students → new group |
| `Lessons.dc.html` (student) | `list`, `video`, `won` | Lessons as notebooks · Lesson page with the in-page player (watermark, speed, volume, full screen) · "+20" first-watch burst |
| `Exams.dc.html` (student) | `now`, `late`, `done`, `report` | Exams with 3 tabs · One-page full report |
| `Parent.dc.html` (parent, phone first) | `login`, `home`, `add` | Login with child code + parent phone · Home · "Add another child" sheet |

Both themes are in every file: `[data-t=dark]` and `[data-t=light]` token blocks. The prototypes are
drawn in the `plum_lime` preset; in the app the accent/brand tokens come from the theme system.

## Screenshots (`shots/`)

| File | Shows |
|---|---|
| 01 | Students folders (dark) |
| 02 | Students folders (light) · phone: students, groups |
| 03 | Groups shelves (dark) |
| 04 | Group page, dark and light |
| 05 | Lessons notebooks, dark and light |
| 06 | Exam report (one page) · Exams, tab "الحالية" |
| 07 | Exams, tab "اتسلمت" · phone: exams |
| 08 | New-group dialog · Parent login · Parent home |
| 09 | Parent: add another child |
| 10–12 | Phone: students, groups, exams, group page, student file, lessons, lesson page |
| 13 | Exams, tab "متأخرة" with the late stamp |
| 14 | Lesson page with the in-page player · first-watch points |

Hover states are not in the screenshots: folder (paper lifts, front tilts), box (folder tabs rise),
notebook (cover opens on its spine and shows the play button), exam paper (lifts and tilts). They are
in each file's `<style>` block.
