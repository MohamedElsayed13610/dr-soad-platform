"""One-off (Phase R2): lessons that still hold a plain Zoom link get matched to the cloud recording
it points at, so they play in the page's own player.

    python -m app.cli.match_zoom_links            # report only
    python -m app.cli.match_zoom_links --apply    # link the matched lessons

Recordings are listed once for the last ZOOM_MATCH_MONTHS months; every link is compared with the
recordings' share and play links. Lessons that can't be matched keep their link (they open in a new
tab, never complete, and show «لسه لينك Zoom» on /admin/lessons) and are listed at the end.
Prints lesson ids and titles only, never a link.
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, timedelta

from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.courses import Lesson
from app.services import lesson_video, zoom


def run(*, apply: bool, today: date | None = None, out=sys.stdout) -> tuple[int, int]:
    """Returns (matched, not matched)."""
    with SessionLocal() as db:
        lessons = [
            lesson for lesson in db.scalars(select(Lesson).where(Lesson.zoom_file_id.is_(None), Lesson.recording_url.is_not(None)).order_by(Lesson.id)).all()
            if zoom.is_zoom_link(lesson.recording_url)
        ]
        if not lessons:
            print("No lessons with a plain Zoom link.", file=out)
            return 0, 0
        if not settings.zoom_configured:
            print(f"{len(lessons)} lessons have a plain Zoom link, but Zoom is not connected (ZOOM_* values).", file=out)
            return 0, len(lessons)
        today = today or date.today()
        recordings = zoom.list_recordings(today - timedelta(days=31 * settings.zoom_match_months), today)
        matched, missing = 0, []
        for lesson in lessons:
            found = zoom.match_link(lesson.recording_url or "", recordings)
            if found is None:
                missing.append(lesson)
                continue
            rec, f = found
            matched += 1
            print(f"matched  lesson {lesson.id} «{lesson.title}» → {rec.topic} ({rec.start_time:%Y-%m-%d})" if rec.start_time else f"matched  lesson {lesson.id} «{lesson.title}» → {rec.topic}", file=out)
            if apply:
                lesson_video.link_recording(lesson, rec.uuid, f.id)
        if apply:
            db.commit()
        for lesson in missing:
            print(f"NOT matched  lesson {lesson.id} «{lesson.title}»", file=out)
        print(f"{matched} matched{' and linked' if apply else ' (report only; --apply links them)'}, {len(missing)} not matched.", file=out)
        return matched, len(missing)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true", help="link the matched lessons (default: report only)")
    args = parser.parse_args()
    try:
        run(apply=args.apply)
    except zoom.ZoomError as exc:
        print(f"Zoom did not answer: {type(exc).__name__}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
