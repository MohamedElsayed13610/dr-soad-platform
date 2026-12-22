"""The student live page (design Student-Live, SPEC §10): one bounded request for the next session,
this week's sessions and exams, her attendance and the sessions she missed or attended."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.time import CAIRO_TZ, to_cairo, utcnow
from app.models.groups import StudentGroup
from app.models.identity import User
from app.models.live import AttendanceRecord, LiveSession
from app.schemas.live import LivePageAttendance, LivePageOut, LivePastRow, LiveWeekItem
from app.services import live_sessions as live
from app.services.access import course_titles_for, load_student_access
from app.services.student_exams import eligible_exams

PAST_LIMIT = 10
WEEK_DAYS = 7


def _today_start(now: datetime) -> datetime:
    """Midnight today in Cairo, as an aware datetime (the week strip starts today)."""
    cairo = to_cairo(now)
    assert cairo is not None
    return datetime(cairo.year, cairo.month, cairo.day, tzinfo=CAIRO_TZ)


def my_live_page(db: Session, academy_id: int, user: User) -> LivePageOut:
    access = load_student_access(db, user)
    group = db.get(StudentGroup, min(access.group_ids)) if access.group_ids else None
    page = LivePageOut(
        group_name=group.name if group else None,
        schedule_text=group.schedule_text if group else "",
        late_threshold_minutes=live._late_threshold_minutes(db, academy_id),
        join_open_minutes=live._join_open_minutes(db, academy_id),
    )
    if not access.subscription_ok or not access.course_ids:
        return page

    now = utcnow()
    week_end = _today_start(now) + timedelta(days=WEEK_DAYS)
    visible = live.student_sessions_stmt(academy_id, access)
    coming = db.scalars(
        visible.where(LiveSession.ends_at >= now, LiveSession.starts_at < week_end).order_by(LiveSession.starts_at.asc())
    ).all()
    if not coming:
        # The next session may be more than a week away: still show it with its countdown.
        coming = db.scalars(visible.where(LiveSession.ends_at >= now).order_by(LiveSession.starts_at.asc()).limit(1)).all()
    past = db.scalars(visible.where(LiveSession.ends_at < now).order_by(LiveSession.starts_at.desc()).limit(PAST_LIMIT)).all()

    ids = [s.id for s in [*coming, *past]]
    rows = {
        r.live_session_id: r for r in db.scalars(
            select(AttendanceRecord).where(AttendanceRecord.user_id == user.id, AttendanceRecord.live_session_id.in_(ids))
        ).all()
    } if ids else {}

    nxt = coming[0] if coming else None
    if nxt is not None:
        title = course_titles_for(db, {nxt.course_id}).get(nxt.course_id, "")
        page.next = live.student_card(nxt, now, page.join_open_minutes, title, rows.get(nxt.id))

    page.week = [LiveWeekItem(kind="session", title=s.title, starts_at=s.starts_at) for s in coming if s.starts_at < week_end]
    page.week += [
        LiveWeekItem(kind="exam", title=e.title, starts_at=e.starts_at)
        for e in eligible_exams(db, academy_id, user, access)
        if e.starts_at is not None and now <= e.starts_at < week_end
    ]
    page.week.sort(key=lambda item: item.starts_at)

    page.past = []
    for s in past:
        row = rows.get(s.id)
        # No row: absent if the job hasn't closed the session yet (it will mark her absent within minutes);
        # if it was closed without her, she wasn't in its audience then (joined the group later).
        status = row.status.value if row else ("unmarked" if s.attendance_finalized_at else "absent")
        late = None
        if status == "late" and row is not None and row.joined_at is not None:
            late = max(1, int((row.joined_at - s.starts_at).total_seconds() // 60))
        page.past.append(LivePastRow(
            id=s.id, title=s.title, starts_at=s.starts_at, status=status, minutes_late=late,
            recording_open_url=live.recording_open_url(s, now),
        ))

    ended = visible.where(LiveSession.ends_at < now).with_only_columns(LiveSession.id)
    counts = dict(db.execute(
        select(AttendanceRecord.status, func.count())
        .where(AttendanceRecord.user_id == user.id, AttendanceRecord.live_session_id.in_(ended))
        .group_by(AttendanceRecord.status)
    ).all())
    page.attendance = LivePageAttendance(**{status.value: n for status, n in counts.items()})
    # Ended but not closed yet, and she never joined: counted as absent now, like its row above.
    mine = select(AttendanceRecord.live_session_id).where(AttendanceRecord.user_id == user.id)
    page.attendance.absent += db.scalar(
        select(func.count()).select_from(
            visible.where(LiveSession.ends_at < now, LiveSession.attendance_finalized_at.is_(None), LiveSession.id.not_in(mine)).subquery()
        )
    ) or 0
    return page
