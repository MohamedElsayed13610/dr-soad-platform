"""Server-side lesson watch tracking (SPEC §16, Phase R2).

The lesson player sends a heartbeat (`POST /me/lessons/{id}/watch`) every 10 s while it plays, and
once on play / pause / end, with the player's current position. The server never trusts what the
client says it watched:

- Credit per ping is at most `elapsed wall-clock × 2 + 5 s` (2 = the player's top speed) since the
  previous ping of this student on this lesson (any tab: two tabs share one budget). A gap longer than MAX_GAP_S counts as
  MAX_GAP_S, so pausing (or closing the tab) does not bank credit for a later forged jump.
- Only new ground earns: credit = min(position − max_position_s, budget). Replays and backward seeks
  earn nothing; a forward jump earns at most the budget. `max_position_s` grows only by credit.
- Complete when `watched_s ≥ 90 %` of the watch's duration. A Zoom recording's duration comes from
  Zoom (stored on the lesson when it was linked); the client's figure is ignored. A YouTube video's
  is the player-reported length, fixed on the first ping that reports one, but never under
  MIN_DURATION_S or under half the admin's «المدة» (so a forged short duration can't make a long
  lesson quick; an admin who rounded the minutes up doesn't block completion either).

Who is tracked: a student with access, on a tracked source (services/video.py TRACKED_SOURCES: our
player for Zoom recordings, YouTube), on a lesson of their own stage. Review lessons (D5, «مراجعة»),
Drive embeds and Zoom links not matched to a recording answer `tracked: false` and write nothing.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.courses import Lesson, LessonWatch, WatchCompletion
from app.schemas.courses import WatchOut
from app.services import video as video_svc

COMPLETE_RATIO = 0.9
CREDIT_RATE = 2.0  # credited seconds per wall-clock second (the player plays at up to 2×)
CREDIT_GRACE_S = 5.0
MAX_GAP_S = 30.0  # three missed heartbeats
MIN_DURATION_S = 60.0
ADMIN_DURATION_FLOOR = 0.5


@dataclass(frozen=True)
class LessonTracking:
    """Whether a student's watch of a lesson can complete."""

    tracked: bool  # the player's heartbeat counts (a tracked source, own stage)
    server_duration_s: int | None = None  # Zoom: the recording's length, not the client's

    @property
    def counts(self) -> bool:
        return self.tracked


def tracking_for(lesson: Lesson, *, is_review: bool) -> LessonTracking:
    if is_review or not video_svc.is_tracked(lesson):
        return LessonTracking(tracked=False)
    server = lesson.video_duration_s if lesson.zoom_file_id and lesson.video_duration_s else None
    return LessonTracking(tracked=True, server_duration_s=server)


def credit_budget(last_ping_at: datetime | None, now: datetime) -> float:
    """The most a ping at `now` may credit."""
    if last_ping_at is None:
        return CREDIT_GRACE_S
    elapsed = (now - last_ping_at).total_seconds()
    return min(max(elapsed, 0.0), MAX_GAP_S) * CREDIT_RATE + CREDIT_GRACE_S


def measured_duration(reported_s: float | None, admin_minutes: int | None) -> float:
    admin_s = float(admin_minutes or 0) * 60
    floor = max(MIN_DURATION_S, ADMIN_DURATION_FLOOR * admin_s)
    if reported_s is None or reported_s <= 0:
        return max(admin_s, MIN_DURATION_S)
    return max(float(reported_s), floor)


def effective_duration(watch: LessonWatch, admin_minutes: int | None) -> float:
    return watch.duration_s if watch.duration_s else measured_duration(None, admin_minutes)


def required_seconds(duration_s: float) -> float:
    return COMPLETE_RATIO * duration_s


def apply_ping(watch: LessonWatch, *, position_s: float, reported_duration_s: float | None, admin_minutes: int | None, now: datetime) -> bool:
    """Credits one heartbeat onto `watch` (pure: no database). True if this ping completed the lesson."""
    if not watch.duration_s and reported_duration_s and reported_duration_s > 0:
        watch.duration_s = measured_duration(reported_duration_s, admin_minutes)
    duration = effective_duration(watch, admin_minutes)
    max_pos = watch.max_position_s or 0.0
    position = min(max(float(position_s), 0.0), duration)

    credit = min(max(position - max_pos, 0.0), credit_budget(watch.last_ping_at, now))
    watch.max_position_s = max_pos + credit
    watch.watched_s = (watch.watched_s or 0.0) + credit
    # Resume point: on a first watch only where the credit reached; after completion, anywhere.
    watch.last_position_s = position if watch.first_completed_at else min(position, watch.max_position_s)
    watch.last_ping_at = now

    if watch.first_completed_at is None and watch.watched_s >= required_seconds(duration) - 1e-6:
        watch.first_completed_at = now
        watch.completion = WatchCompletion.watched
        return True
    return False


def _locked_watch(db: Session, user_id: int, lesson_id: int) -> LessonWatch:
    """The student's watch row, created if missing, locked for this transaction (two tabs pinging at
    once are applied one after the other)."""
    db.execute(
        pg_insert(LessonWatch).values(user_id=user_id, lesson_id=lesson_id)
        .on_conflict_do_nothing(index_elements=["user_id", "lesson_id"])
    )
    return db.scalars(
        select(LessonWatch).where(LessonWatch.user_id == user_id, LessonWatch.lesson_id == lesson_id)
        .with_for_update().execution_options(populate_existing=True)
    ).one()


def watch_out(watch: LessonWatch | None, lesson: Lesson, tracking: LessonTracking, *, completed_now: bool = False) -> WatchOut:
    if watch and watch.duration_s:
        duration = watch.duration_s
    else:
        duration = float(tracking.server_duration_s or measured_duration(None, lesson.duration_minutes))
    return WatchOut(
        tracked=tracking.tracked,
        completed=bool(watch and watch.first_completed_at and (lesson.recording_url or lesson.zoom_file_id)),
        completed_now=completed_now,
        max_position_s=round(watch.max_position_s, 1) if watch else 0.0,
        last_position_s=round(watch.last_position_s, 1) if watch else 0.0,
        watched_s=round(watch.watched_s, 1) if watch else 0.0,
        required_s=round(required_seconds(duration), 1),
    )


def ping(db: Session, user_id: int, lesson: Lesson, tracking: LessonTracking, *, position_s: float, duration_s: float | None, academy_id: int | None = None) -> WatchOut:
    if not tracking.tracked:
        existing = db.scalar(select(LessonWatch).where(LessonWatch.user_id == user_id, LessonWatch.lesson_id == lesson.id))
        return watch_out(existing, lesson, tracking)
    watch = _locked_watch(db, user_id, lesson.id)
    if tracking.server_duration_s:
        watch.duration_s, duration_s = float(tracking.server_duration_s), None
    completed_now = apply_ping(watch, position_s=position_s, reported_duration_s=duration_s, admin_minutes=lesson.duration_minutes, now=utcnow())
    awarded, total, sticker = 0, None, None
    if completed_now and academy_id is not None:
        # R3 lesson_first_watch, in the same transaction as the completion.
        from app.services import points as points_svc

        before = points_svc.group_total(db, user_id)
        awarded = points_svc.lesson_watched(db, academy_id, user_id, lesson)
        total = points_svc.group_total(db, user_id)
        sticker = points_svc.sticker_crossed(db, academy_id, before, total)
    db.commit()
    out = watch_out(watch, lesson, tracking, completed_now=completed_now)
    return out.model_copy(update={"points_awarded": awarded, "points_total": total, "sticker": sticker})
