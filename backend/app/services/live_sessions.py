"""Live sessions + attendance (ARCHITECTURE.md §4.3, §5.3, §8). One shared attendance-upsert path
for admin one-tap/bulk/finalize and student self-join. Attendance earns no points (automatic
points were removed in P0.5; per-group manual points come with P1).
"""

from __future__ import annotations

import io
from datetime import timedelta
from typing import TYPE_CHECKING

from fastapi import Request
from openpyxl import Workbook
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, GoneError, NotFoundError
from app.core.themes import DEFAULT_DISPLAY_NAME
from app.core.time import to_cairo, utcnow
from app.models.courses import Course
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import User
from app.models.live import AttendanceRecord, AttendanceSource, AttendanceStatus, LiveSession
from app.core.config import settings
from app.services import points as points_svc
from app.services.audit import record_audit
from app.services.excel_style import write_report_sheet
from app.services.excel_safe import save_workbook
from app.schemas.live import (
    AdminLiveSessionOut,
    AttendanceRow,
    AttendanceSheetOut,
    AttendanceSummary,
    FollowUpRow,
    JoinResponse,
    LiveSessionCard,
    LiveSessionIn,
    LiveSessionPatch,
    MyAttendance,
)

if TYPE_CHECKING:
    from app.services.access import StudentAccess


# ------------------------------------------------------------------------------- audience ----

def audience_ids(db: Session, course_id: int, group_id: int | None) -> set[int]:
    """Everyone with real access to the course (services/courses.py's set-based rule), narrowed to
    one group's members when the session specifies a group ("narrows" per the ERD, not "restricts
    to" — a session's group must already have course access, so this is an intersection, not an
    independent grant)."""
    from app.services.courses import course_student_ids

    base = course_student_ids(db, course_id)
    if group_id:
        member_ids = set(db.scalars(select(GroupMembership.user_id).where(GroupMembership.group_id == group_id)).all())
        return base & member_ids
    return base


# --------------------------------------------------------------------- per-student attendance ----

def _rate(present: int, late: int, total: int) -> int:
    # "Attended" = present or late (they showed up, on time or not); absent/excused don't count
    # toward the rate, and unmarked sessions are excluded from `total` entirely.
    return round((present + late) / total * 100) if total else 0


def attendance_summary_for_student(db: Session, user_id: int, *, since=None, until=None, course_ids=None) -> dict:
    """Her attendance counts and rate; `course_ids` narrows it to those courses' sessions (one stage)."""
    stmt = select(AttendanceRecord.status, func.count()).where(AttendanceRecord.user_id == user_id)
    if since is not None or until is not None or course_ids is not None:
        stmt = stmt.join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        if course_ids is not None:
            stmt = stmt.where(LiveSession.course_id.in_(list(course_ids)))
        if since is not None:
            stmt = stmt.where(LiveSession.starts_at >= since)
        if until is not None:
            stmt = stmt.where(LiveSession.starts_at <= until)
    rows = db.execute(stmt.group_by(AttendanceRecord.status)).all()
    counts = {status.value: count for status, count in rows}
    present, late, absent, excused = counts.get("present", 0), counts.get("late", 0), counts.get("absent", 0), counts.get("excused", 0)
    total = present + late + absent + excused
    return {"total": total, "present": present, "absent": absent, "late": late, "excused": excused, "rate": _rate(present, late, total)}


def attendance_summary_by_user(db: Session, user_ids: list[int]) -> dict[int, dict]:
    """Batched version of attendance_summary_for_student() for a page of students at once (admin
    reports list) -- one grouped query instead of one query per student."""
    if not user_ids:
        return {}
    rows = db.execute(
        select(AttendanceRecord.user_id, AttendanceRecord.status, func.count())
        .where(AttendanceRecord.user_id.in_(user_ids)).group_by(AttendanceRecord.user_id, AttendanceRecord.status)
    ).all()
    by_user: dict[int, dict[str, int]] = {}
    for user_id, status, count in rows:
        by_user.setdefault(user_id, {})[status.value] = count
    out: dict[int, dict] = {}
    for user_id in user_ids:
        counts = by_user.get(user_id, {})
        present, late, absent, excused = counts.get("present", 0), counts.get("late", 0), counts.get("absent", 0), counts.get("excused", 0)
        total = present + late + absent + excused
        out[user_id] = {"total": total, "present": present, "absent": absent, "late": late, "excused": excused, "rate": _rate(present, late, total)}
    return out


# ------------------------------------------------------------------------------- admin CRUD ----

def _status_window(now, starts_at, ends_at) -> str:
    if now < starts_at:
        return "upcoming"
    if now > ends_at:
        return "ended"
    return "live"


def _to_admin_out(
    db: Session, session: LiveSession, *, audience: set[int] | None = None, rows: list[AttendanceRecord] | None = None,
    course: Course | None = None, group: StudentGroup | None = None,
) -> AdminLiveSessionOut:
    """`audience`/`rows`/`course`/`group` can be passed in by a caller that already loaded them
    (the attendance sheet, the admin list)."""
    if course is None:
        course = db.get(Course, session.course_id)
    if group is None and session.group_id:
        group = db.get(StudentGroup, session.group_id)
    if audience is None:
        audience = audience_ids(db, session.course_id, session.group_id)
    if rows is None:
        rows = db.scalars(select(AttendanceRecord).where(AttendanceRecord.live_session_id == session.id)).all()
    by_student = {r.user_id: r for r in rows}
    counts = AttendanceSummary(present=0, late=0, absent=0, excused=0, unmarked=0)
    for student_id in audience:
        row = by_student.get(student_id)
        status = row.status.value if row else "unmarked"
        setattr(counts, status, getattr(counts, status) + 1)

    return AdminLiveSessionOut(
        id=session.id, title=session.title, description=session.description, course_id=session.course_id,
        course_title=course.title if course else "",
        track=course.track.value if course and course.track else None, stage=course.stage.value if course and course.stage else None,
        group_id=session.group_id, group_name=group.name if group else None,
        provider=session.provider, join_url=session.join_url, starts_at=session.starts_at, ends_at=session.ends_at,
        recording_url=session.recording_url, is_active=session.is_active, attendance_finalized_at=session.attendance_finalized_at,
        audience_count=len(audience), attendance=counts,
    )


def list_admin_sessions(db: Session, academy_id: int, course_id: int | None, group_id: int | None, status: str | None, date_from, date_to) -> list[AdminLiveSessionOut]:
    stmt = select(LiveSession).where(LiveSession.academy_id == academy_id)
    if course_id:
        stmt = stmt.where(LiveSession.course_id == course_id)
    if group_id:
        stmt = stmt.where(LiveSession.group_id == group_id)
    if date_from:
        stmt = stmt.where(LiveSession.ends_at >= date_from)
    if date_to:
        stmt = stmt.where(LiveSession.starts_at <= date_to)
    sessions = db.scalars(stmt.order_by(LiveSession.starts_at.desc())).all()
    now = utcnow()
    out = _admin_rows(db, list(sessions))
    if status:
        out = [o for o in out if _status_window(now, o.starts_at, o.ends_at) == status]
    return out


def _admin_rows(db: Session, sessions: list[LiveSession]) -> list[AdminLiveSessionOut]:
    """The admin list in a fixed number of queries, however many sessions (P-SEC: no N+1)."""
    from app.services.courses import course_student_ids_many

    if not sessions:
        return []
    course_ids = {s.course_id for s in sessions}
    group_ids = {s.group_id for s in sessions if s.group_id}
    courses = {c.id: c for c in db.scalars(select(Course).where(Course.id.in_(course_ids))).all()}
    groups = {g.id: g for g in db.scalars(select(StudentGroup).where(StudentGroup.id.in_(group_ids))).all()} if group_ids else {}
    rosters = course_student_ids_many(db, course_ids)
    members: dict[int, set[int]] = {gid: set() for gid in group_ids}
    if group_ids:
        for gid, uid in db.execute(select(GroupMembership.group_id, GroupMembership.user_id).where(GroupMembership.group_id.in_(group_ids))).all():
            members[gid].add(uid)
    records: dict[int, list[AttendanceRecord]] = {s.id: [] for s in sessions}
    for r in db.scalars(select(AttendanceRecord).where(AttendanceRecord.live_session_id.in_(records.keys()))).all():
        records[r.live_session_id].append(r)
    out = []
    for s in sessions:
        audience = rosters.get(s.course_id, set())
        if s.group_id:
            audience = audience & members.get(s.group_id, set())
        out.append(_to_admin_out(db, s, audience=audience, rows=records[s.id], course=courses.get(s.course_id), group=groups.get(s.group_id) if s.group_id else None))
    return out


def get_session_or_404(db: Session, academy_id: int, session_id: int) -> LiveSession:
    session = db.scalar(select(LiveSession).where(LiveSession.id == session_id, LiveSession.academy_id == academy_id))
    if not session:
        raise NotFoundError(code="SESSION_NOT_FOUND", message="الحصة دي مش موجودة")
    return session


def create_session(db: Session, academy_id: int, payload: LiveSessionIn, actor: User, request: Request | None) -> AdminLiveSessionOut:
    if not db.scalar(select(Course.id).where(Course.id == payload.course_id, Course.academy_id == academy_id)):
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
    if payload.group_id and not db.scalar(select(StudentGroup.id).where(StudentGroup.id == payload.group_id, StudentGroup.academy_id == academy_id)):
        raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")

    session = LiveSession(
        academy_id=academy_id, title=payload.title.strip(), description=payload.description.strip(),
        course_id=payload.course_id, group_id=payload.group_id, provider=payload.provider.strip() or "Zoom",
        join_url=payload.join_url.strip(), starts_at=payload.starts_at, ends_at=payload.ends_at,
        recording_url=(payload.recording_url or "").strip() or None, is_active=payload.is_active, created_by=actor.id,
    )
    db.add(session)
    db.flush()
    record_audit(db, academy_id=academy_id, actor=actor, action="live_session.create", entity_type="live_session", entity_id=str(session.id), summary={"title": session.title}, request=request)
    db.commit()
    return _to_admin_out(db, session)


def update_session(db: Session, academy_id: int, session: LiveSession, payload: LiveSessionPatch, actor: User, request: Request | None) -> AdminLiveSessionOut:
    data = payload.model_dump(exclude_unset=True)
    if "course_id" in data and data["course_id"] is not None:
        if not db.scalar(select(Course.id).where(Course.id == data["course_id"], Course.academy_id == academy_id)):
            raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
        session.course_id = data["course_id"]
    if "group_id" in data:
        if data["group_id"] and not db.scalar(select(StudentGroup.id).where(StudentGroup.id == data["group_id"], StudentGroup.academy_id == academy_id)):
            raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
        session.group_id = data["group_id"]
    for field in ("title", "description", "provider", "join_url"):
        if field in data and data[field] is not None:
            setattr(session, field, data[field].strip())
    if "starts_at" in data and data["starts_at"] is not None:
        session.starts_at = data["starts_at"]
    if "ends_at" in data and data["ends_at"] is not None:
        session.ends_at = data["ends_at"]
    if session.ends_at <= session.starts_at:
        raise ConflictError(code="INVALID_TIME_RANGE", message="وقت النهاية لازم يكون بعد وقت البداية")
    if "recording_url" in data:
        session.recording_url = (data["recording_url"] or "").strip() or None
    if "is_active" in data and data["is_active"] is not None:
        session.is_active = data["is_active"]

    record_audit(db, academy_id=academy_id, actor=actor, action="live_session.update", entity_type="live_session", entity_id=str(session.id), summary=data, request=request)
    db.commit()
    return _to_admin_out(db, session)


def delete_session(db: Session, academy_id: int, session: LiveSession, actor: User, request: Request | None) -> None:
    # Cascades to attendance_records (ON DELETE CASCADE).
    record_audit(db, academy_id=academy_id, actor=actor, action="live_session.delete", entity_type="live_session", entity_id=str(session.id), summary={"title": session.title}, request=request)
    db.delete(session)
    db.commit()


# --------------------------------------------------------------------------- attendance sheet ----

def attendance_sheet(db: Session, academy_id: int, session: LiveSession) -> AttendanceSheetOut:
    from app.models.identity import StudentProfile

    audience = audience_ids(db, session.course_id, session.group_id)
    # Students and their grade in one query; the summary below reuses audience + records (P-SEC).
    student_rows = db.execute(
        select(User, StudentProfile.grade_level, StudentProfile.phone, StudentProfile.guardian_phone)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id).where(User.id.in_(audience))
    ).all() if audience else []
    students = [user for user, *_ in student_rows]
    grades = {user.id: grade for user, grade, *_ in student_rows}
    phones = {user.id: (phone or "", guardian or "") for user, _, phone, guardian in student_rows}
    records = db.scalars(select(AttendanceRecord).where(AttendanceRecord.live_session_id == session.id)).all()
    rows_by_student = {r.user_id: r for r in records}

    counts = AttendanceSummary(present=0, late=0, absent=0, excused=0, unmarked=0)
    out_rows: list[AttendanceRow] = []
    for student in sorted(students, key=lambda s: s.full_name.lower()):
        row = rows_by_student.get(student.id)
        status = row.status.value if row else "unmarked"
        setattr(counts, status, getattr(counts, status) + 1)
        grade = grades.get(student.id)
        out_rows.append(AttendanceRow(
            student_id=student.id, full_name=student.full_name, student_code=student.student_code,
            grade_level=grade.value if grade else None, status=status, source=row.source.value if row else None,
            joined_at=row.joined_at if row else None, note=row.note if row else "",
            phone=phones.get(student.id, ("", ""))[0], guardian_phone=phones.get(student.id, ("", ""))[1],
        ))
    names = {s.id: s.full_name for s in students}
    return AttendanceSheetOut(
        session=_to_admin_out(db, session, audience=audience, rows=list(records)), counts=counts, students=out_rows,
        late_threshold_minutes=_late_threshold_minutes(db, academy_id),
        follow_up=follow_up(db, names, {uid: g for uid, (_, g) in phones.items()}),
    )


ABSENT_STREAK = 2
LATE_MONTH = 4


def follow_up(db: Session, names: dict[int, str], guardian_phones: dict[int, str]) -> list[FollowUpRow]:
    """SPEC §10 "محتاجين متابعة" among these students: absent in their last two finished sessions,
    or late 4+ times this Cairo month. Two queries, whatever the number of students."""
    if not names:
        return []
    now = utcnow()
    ranked = (
        select(
            AttendanceRecord.user_id, AttendanceRecord.status,
            func.row_number().over(partition_by=AttendanceRecord.user_id, order_by=LiveSession.starts_at.desc()).label("n"),
        )
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id.in_(names), LiveSession.ends_at <= now)
        .subquery()
    )
    last_two: dict[int, list[AttendanceStatus]] = {}
    for uid, status, _ in db.execute(select(ranked).where(ranked.c.n <= ABSENT_STREAK)).all():
        last_two.setdefault(uid, []).append(status)
    month_start = to_cairo(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    lates = dict(db.execute(
        select(AttendanceRecord.user_id, func.count())
        .join(LiveSession, LiveSession.id == AttendanceRecord.live_session_id)
        .where(AttendanceRecord.user_id.in_(names), AttendanceRecord.status == AttendanceStatus.late, LiveSession.starts_at >= month_start)
        .group_by(AttendanceRecord.user_id)
    ).all())
    out: list[FollowUpRow] = []
    for uid, name in sorted(names.items(), key=lambda kv: kv[1]):
        statuses = last_two.get(uid, [])
        if len(statuses) == ABSENT_STREAK and all(s == AttendanceStatus.absent for s in statuses):
            out.append(FollowUpRow(student_id=uid, full_name=name, reason="absent_streak", count=ABSENT_STREAK, guardian_phone=guardian_phones.get(uid, "")))
        if lates.get(uid, 0) >= LATE_MONTH:
            out.append(FollowUpRow(student_id=uid, full_name=name, reason="late_month", count=lates[uid], guardian_phone=guardian_phones.get(uid, "")))
    return out


def _apply_attendance(db: Session, session: LiveSession, student_id: int, status: str, note: str | None, actor: User) -> None:
    row = db.scalar(select(AttendanceRecord).where(AttendanceRecord.live_session_id == session.id, AttendanceRecord.user_id == student_id))
    if status == "unmarked":
        if row:
            db.delete(row)
            db.flush()
        # R3: the session's points follow the mark (present → absent takes them back).
        points_svc.attendance_changed(db, session.academy_id, session, student_id, None, actor.id)
        return

    enum_status = AttendanceStatus(status)
    if not row:
        row = AttendanceRecord(live_session_id=session.id, user_id=student_id)
        db.add(row)
    row.status = enum_status
    row.source = AttendanceSource.admin
    row.marked_by = actor.id
    if note is not None:
        row.note = note
    db.flush()
    points_svc.attendance_changed(db, session.academy_id, session, student_id, enum_status, actor.id)


def update_one(db: Session, academy_id: int, session: LiveSession, student_id: int, status: str, note: str | None, actor: User, request: Request | None) -> AttendanceSheetOut:
    if student_id not in audience_ids(db, session.course_id, session.group_id):
        raise NotFoundError(code="STUDENT_NOT_IN_AUDIENCE", message="الطالب ده مش من طلبة الحصة دي")
    _apply_attendance(db, session, student_id, status, note, actor)
    # A change made after the session's attendance was already finalized is a correction, not the
    # original recording -- logged under a distinct action so the audit log itself shows which is
    # which (Scope C #7), not just via attendance_finalized_at's current value.
    already_finalized = session.attendance_finalized_at is not None
    action = "attendance.correct" if already_finalized else "attendance.update"
    summary = {"student_id": student_id, "status": status}
    if already_finalized:
        summary["corrected_after_finalization"] = True
    record_audit(db, academy_id=academy_id, actor=actor, action=action, entity_type="live_session", entity_id=str(session.id), summary=summary, request=request)
    db.commit()
    return attendance_sheet(db, academy_id, session)


def bulk_update(db: Session, academy_id: int, session: LiveSession, records: list[dict], actor: User, request: Request | None) -> AttendanceSheetOut:
    audience = audience_ids(db, session.course_id, session.group_id)
    for record in records:
        if record["student_id"] not in audience:
            continue
        _apply_attendance(db, session, record["student_id"], record["status"], record.get("note"), actor)
    already_finalized = session.attendance_finalized_at is not None
    action = "attendance.correct" if already_finalized else "attendance.bulk_update"
    summary = {"count": len(records)}
    if already_finalized:
        summary["corrected_after_finalization"] = True
    record_audit(db, academy_id=academy_id, actor=actor, action=action, entity_type="live_session", entity_id=str(session.id), summary=summary, request=request)
    db.commit()
    return attendance_sheet(db, academy_id, session)


def close_attendance(db: Session, session: LiveSession) -> int:
    """SPEC §10: whoever never joined is absent. Marks every audience member without a row as absent
    (source `finalize`) and stamps the session; returns how many were marked. No commit."""
    audience = audience_ids(db, session.course_id, session.group_id)
    marked = set(db.scalars(select(AttendanceRecord.user_id).where(AttendanceRecord.live_session_id == session.id)).all())
    missing = sorted(audience - marked)
    for user_id in missing:
        db.add(AttendanceRecord(live_session_id=session.id, user_id=user_id, status=AttendanceStatus.absent, source=AttendanceSource.finalize))
    session.attendance_finalized_at = utcnow()
    db.flush()
    if missing and points_svc.values(db, session.academy_id).absent:  # absence costs points only when set
        for user_id in missing:
            points_svc.attendance_changed(db, session.academy_id, session, user_id, AttendanceStatus.absent)
    return len(missing)


def finalize(db: Session, academy_id: int, session: LiveSession, actor: User, request: Request | None) -> AttendanceSheetOut:
    """Close attendance now (the scheduler does the same after `ends_at`): students who never joined
    become absent. Idempotent: a repeated click returns the same sheet with no new audit entry."""
    if session.attendance_finalized_at is not None:
        return attendance_sheet(db, academy_id, session)
    absent = close_attendance(db, session)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="attendance.finalize", entity_type="live_session",
        entity_id=str(session.id), summary={"marked_absent": absent}, request=request,
    )
    db.commit()
    return attendance_sheet(db, academy_id, session)


def export_attendance_xlsx(sheet: AttendanceSheetOut, *, academy_name: str = DEFAULT_DISPLAY_NAME) -> bytes:
    labels = {"present": "حاضر", "late": "متأخر", "absent": "غائب", "excused": "بعذر", "unmarked": "غير محدد"}
    wb = Workbook()
    ws = wb.active
    ws.title = "Attendance"
    rows = [
        [
            row.student_code or "", row.full_name, row.grade_level or "", labels.get(row.status, row.status),
            row.joined_at.strftime("%Y-%m-%d %H:%M") if row.joined_at else "", row.note,
        ]
        for row in sheet.students
    ]
    write_report_sheet(
        ws, report_title=f"Attendance — {sheet.session.title}", headers=["Student ID", "Full Name", "Grade", "Status", "Joined At", "Note"],
        rows=rows, academy_name=academy_name,
        totals_row=["", f"Total: {len(sheet.students)}", "", f"P {sheet.counts.present} / L {sheet.counts.late} / A {sheet.counts.absent}", "", ""] if sheet.students else None,
        column_widths=[14, 24, 8, 12, 16, 30],
    )
    buf = io.BytesIO()
    save_workbook(wb, buf)
    return buf.getvalue()


# --------------------------------------------------------------------------------- student ----

def list_my_sessions(
    db: Session, academy_id: int, user: User, status_filter: str | None, access: StudentAccess | None = None,
    known_titles: dict[int, str] | None = None,
) -> list[LiveSessionCard]:
    from app.services.access import course_titles_for, load_student_access

    access = access or load_student_access(db, user)
    if not access.subscription_ok or not access.course_ids:
        return []

    sessions = db.scalars(student_sessions_stmt(academy_id, access).order_by(LiveSession.starts_at.asc())).all()
    if not sessions:
        return []

    # One query each for course titles and this student's attendance rows, not one per session.
    course_titles = course_titles_for(db, {s.course_id for s in sessions}, known_titles)
    attendance = {
        r.live_session_id: r for r in db.scalars(
            select(AttendanceRecord).where(AttendanceRecord.user_id == user.id, AttendanceRecord.live_session_id.in_([s.id for s in sessions]))
        ).all()
    }
    join_open_minutes = _join_open_minutes(db, academy_id)

    now = utcnow()
    return [
        student_card(s, now, join_open_minutes, course_titles.get(s.course_id, ""), attendance.get(s.id))
        for s in sessions if not status_filter or status_filter == _status_window(now, s.starts_at, s.ends_at)
    ]


def student_sessions_stmt(academy_id: int, access: StudentAccess):
    """Active sessions of this student's courses, for the whole course or one of her groups."""
    return select(LiveSession).where(
        LiveSession.academy_id == academy_id, LiveSession.course_id.in_(access.course_ids), LiveSession.is_active.is_(True),
        or_(LiveSession.group_id.is_(None), LiveSession.group_id.in_(access.group_ids)),
    )


def recording_open_url(s: LiveSession, now) -> str | None:
    """The access-checked redirect for an ended session's recording, never the stored link (SECURITY.md B4)."""
    ended = _status_window(now, s.starts_at, s.ends_at) == "ended"
    return f"{settings.api_prefix}/me/live-sessions/{s.id}/recording" if ended and s.recording_url else None


def student_card(s: LiveSession, now, join_open_minutes: int, course_title: str, row: AttendanceRecord | None) -> LiveSessionCard:
    window = _status_window(now, s.starts_at, s.ends_at)
    join_opens_at = s.starts_at - timedelta(minutes=join_open_minutes)
    return LiveSessionCard(
        id=s.id, title=s.title, course_id=s.course_id, course_title=course_title,
        provider=s.provider, starts_at=s.starts_at, ends_at=s.ends_at,
        recording_open_url=recording_open_url(s, now),
        can_join=window in ("upcoming", "live") and join_opens_at <= now <= s.ends_at, join_opens_at=join_opens_at,
        my_attendance=MyAttendance(status=row.status.value if row else "unmarked", joined_at=row.joined_at if row else None),
    )


def _join_open_minutes(db: Session, academy_id: int) -> int:
    from app.models.academy import AcademySettings

    row = db.get(AcademySettings, academy_id)
    return row.join_open_minutes_before if row else 10


def _late_threshold_minutes(db: Session, academy_id: int) -> int:
    from app.models.academy import AcademySettings

    row = db.get(AcademySettings, academy_id)
    return row.late_threshold_minutes if row else 15


def recording_redirect_url(db: Session, academy_id: int, user: User, session_id: int, request: Request | None) -> str:
    """An ended session's recording link, only for a student in its audience; audited (SECURITY.md B4)."""
    from app.services.access import load_student_access

    session = db.scalar(select(LiveSession).where(LiveSession.id == session_id, LiveSession.academy_id == academy_id))
    access = load_student_access(db, user)
    visible = (
        session is not None and session.is_active and session.recording_url and access.subscription_ok
        and session.course_id in access.course_ids and (session.group_id is None or session.group_id in access.group_ids)
        and utcnow() > session.ends_at
    )
    if not visible:
        raise NotFoundError(code="RECORDING_NOT_FOUND", message="التسجيل مش متاح")
    record_audit(db, academy_id=academy_id, actor=user, action="live.recording_open", entity_type="live_session", entity_id=str(session.id), request=request)
    db.commit()
    return session.recording_url


def join_session(db: Session, academy_id: int, user: User, session_id: int, request: Request | None) -> JoinResponse:
    session = db.scalar(select(LiveSession).where(LiveSession.id == session_id, LiveSession.academy_id == academy_id))
    if not session:
        raise NotFoundError(code="SESSION_NOT_FOUND", message="الحصة دي مش موجودة")
    if user.id not in audience_ids(db, session.course_id, session.group_id):
        raise NotFoundError(code="SESSION_NOT_FOUND", message="الحصة دي مش موجودة")

    now = utcnow()
    if now > session.ends_at:
        raise GoneError(code="SESSION_ENDED", message="انتهت هذه الحصة")
    join_opens_at = session.starts_at - timedelta(minutes=_join_open_minutes(db, academy_id))
    if not session.is_active or now < join_opens_at:
        raise ConflictError(code="JOIN_NOT_OPEN", message="باب الدخول للحصة لسه ما فتحش")

    row = db.scalar(select(AttendanceRecord).where(AttendanceRecord.live_session_id == session.id, AttendanceRecord.user_id == user.id))

    if row and row.status == AttendanceStatus.excused:
        db.commit()
        return JoinResponse(join_url=session.join_url, attendance_status=row.status.value)

    if row and row.status == AttendanceStatus.present:
        # Never downgrade an existing "present" — but do record the join time if this confirms an
        # admin's manual mark with an actual join.
        if row.joined_at is None:
            row.joined_at = now
            row.source = AttendanceSource.self_join if row.source != AttendanceSource.admin else row.source
        db.commit()
        return JoinResponse(join_url=session.join_url, attendance_status=row.status.value)

    late_cutoff = session.starts_at + timedelta(minutes=_late_threshold_minutes(db, academy_id))
    computed_status = AttendanceStatus.present if now <= late_cutoff else AttendanceStatus.late

    if not row:
        row = AttendanceRecord(live_session_id=session.id, user_id=user.id)
        db.add(row)
    row.status = computed_status
    row.source = AttendanceSource.self_join
    row.joined_at = now
    db.flush()
    points_svc.attendance_changed(db, academy_id, session, user.id, computed_status)  # R3 live_attend
    record_audit(db, academy_id=academy_id, actor=user, action="live_session.join", entity_type="live_session", entity_id=str(session.id), request=request)
    db.commit()
    return JoinResponse(join_url=session.join_url, attendance_status=computed_status.value)
