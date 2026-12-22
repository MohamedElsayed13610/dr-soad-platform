"""P5 part 1 (SPEC §10): automatic online attendance -- late after 15 minutes, the join button opens
10 minutes before, absentees marked by the scheduler after the session ends, "محتاجين متابعة",
guardian phones for the WhatsApp buttons, migration 0020."""

from datetime import timedelta

import pytest

from app.core.time import to_cairo, utcnow
from app.db.scope import get_default_academy_id
from app.jobs.attendance_finalize import _run as run_finalize
from app.models.groups import Enrollment
from app.models.identity import StudentProfile
from app.models.live import AttendanceRecord, AttendanceSource, AttendanceStatus, LiveSession
from tests.test_appearance import _student_client
from tests.test_live_sessions import _login_student, _make_course, _make_student


def _session(db, course, *, starts_min, ends_min, active=True, title="Systems of Equations"):
    now = utcnow()
    s = LiveSession(
        academy_id=get_default_academy_id(db), course_id=course.id, title=title, join_url="https://zoom.us/j/9",
        starts_at=now + timedelta(minutes=starts_min), ends_at=now + timedelta(minutes=ends_min), is_active=active,
    )
    db.add(s)
    db.commit()
    return s


def _enrolled(db, course, code, guardian=""):
    user = _make_student(db, code)
    db.add(Enrollment(user_id=user.id, course_id=course.id))
    if guardian:
        db.get(StudentProfile, user.id).guardian_phone = guardian
    db.commit()
    return user


def test_new_defaults_and_late_after_fifteen_minutes(admin_client, client, db_session):
    settings = admin_client.get("/api/v1/admin/settings").json()
    assert (settings["late_threshold_minutes"], settings["join_open_minutes_before"]) == (15, 10)

    course = _make_course(db_session)
    _enrolled(db_session, course, "TA-070001")
    on_time = _session(db_session, course, starts_min=-14, ends_min=76)
    late = _session(db_session, course, starts_min=-16, ends_min=74)
    soon = _session(db_session, course, starts_min=9, ends_min=99)
    closed = _session(db_session, course, starts_min=11, ends_min=101)
    student = _login_student(client, "TA-070001")
    assert student.post(f"/api/v1/me/live-sessions/{on_time.id}/join").json()["attendance_status"] == "present"
    assert student.post(f"/api/v1/me/live-sessions/{late.id}/join").json()["attendance_status"] == "late"
    # Opens 10 minutes before the start; joining early counts as present.
    assert student.post(f"/api/v1/me/live-sessions/{soon.id}/join").json()["attendance_status"] == "present"
    r = student.post(f"/api/v1/me/live-sessions/{closed.id}/join")
    assert r.status_code == 409 and r.json()["error"]["code"] == "JOIN_NOT_OPEN"


def test_scheduler_marks_absentees_after_the_end(admin_client, client, db_session):
    course = _make_course(db_session)
    joined = _enrolled(db_session, course, "TA-070011")
    excused = _enrolled(db_session, course, "TA-070012")
    missing = _enrolled(db_session, course, "TA-070013")
    ended = _session(db_session, course, starts_min=-120, ends_min=-30)
    running = _session(db_session, course, starts_min=-10, ends_min=80)
    cancelled = _session(db_session, course, starts_min=-120, ends_min=-30, active=False)
    db_session.add_all([
        AttendanceRecord(live_session_id=ended.id, user_id=joined.id, status=AttendanceStatus.late, source=AttendanceSource.self_join, joined_at=ended.starts_at + timedelta(minutes=20)),
        AttendanceRecord(live_session_id=ended.id, user_id=excused.id, status=AttendanceStatus.excused, source=AttendanceSource.admin),
    ])
    db_session.commit()

    assert run_finalize(db_session) == "closed 1 sessions, 1 absent"
    sheet = admin_client.get(f"/api/v1/admin/live-sessions/{ended.id}/attendance").json()
    by_id = {r["student_id"]: (r["status"], r["source"]) for r in sheet["students"]}
    assert by_id == {joined.id: ("late", "self_join"), excused.id: ("excused", "admin"), missing.id: ("absent", "finalize")}
    assert sheet["session"]["attendance_finalized_at"] is not None
    # Running and cancelled sessions are left alone; a second run does nothing.
    for s in (running, cancelled):
        assert admin_client.get(f"/api/v1/admin/live-sessions/{s.id}/attendance").json()["counts"]["absent"] == 0
    assert run_finalize(db_session) == "closed 0 sessions, 0 absent"
    # The pencil still corrects it afterwards.
    r = admin_client.put(f"/api/v1/admin/live-sessions/{ended.id}/attendance/{missing.id}", json={"status": "excused"})
    assert r.status_code == 200 and r.json()["counts"]["excused"] == 2


def test_follow_up_list_and_phones(admin_client, db_session):
    course = _make_course(db_session)
    streak = _enrolled(db_session, course, "TA-070021", guardian="01001234567")
    often_late = _enrolled(db_session, course, "TA-070022")
    fine = _enrolled(db_session, course, "TA-070023")
    # Four ended sessions in the last 3 hours, so inside the current Cairo month.
    cairo_now = to_cairo(utcnow())
    if cairo_now.day == 1 and cairo_now.hour < 4:
        pytest.skip("the four sessions would straddle the start of the month")
    sessions = [_session(db_session, course, starts_min=-180 + i * 40, ends_min=-150 + i * 40) for i in range(4)]
    for i, s in enumerate(sessions):
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=often_late.id, status=AttendanceStatus.late, source=AttendanceSource.self_join))
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=fine.id, status=AttendanceStatus.absent if i == 2 else AttendanceStatus.present, source=AttendanceSource.self_join))
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=streak.id, status=AttendanceStatus.absent if i >= 2 else AttendanceStatus.present, source=AttendanceSource.finalize))
    db_session.commit()
    upcoming = _session(db_session, course, starts_min=30, ends_min=120)

    sheet = admin_client.get(f"/api/v1/admin/live-sessions/{upcoming.id}/attendance").json()
    assert sheet["late_threshold_minutes"] == 15
    follow = [(f["student_id"], f["reason"], f["count"], f["guardian_phone"]) for f in sheet["follow_up"]]
    assert sorted(follow) == sorted([(streak.id, "absent_streak", 2, "01001234567"), (often_late.id, "late_month", 4, "")])
    row = next(r for r in sheet["students"] if r["student_id"] == streak.id)
    assert (row["guardian_phone"], row["phone"]) == ("01001234567", "")


def test_roster_is_admin_only(admin_client, db_session):
    course = _make_course(db_session)
    s = _session(db_session, course, starts_min=-5, ends_min=85)
    student = _student_client(db_session)
    assert student.get(f"/api/v1/admin/live-sessions/{s.id}/attendance").status_code == 403
    assert student.post(f"/api/v1/admin/live-sessions/{s.id}/attendance/finalize").status_code == 403


def test_migration_0020_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.close()
    cfg = _alembic_config()
    query = text("SELECT late_threshold_minutes, join_open_minutes_before FROM academy_settings LIMIT 1")
    alembic_command.downgrade(cfg, "0019")
    try:
        with engine.connect() as conn:
            assert tuple(conn.execute(query).one()) == (10, 15)
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert tuple(conn.execute(query).one()) == (15, 10)
