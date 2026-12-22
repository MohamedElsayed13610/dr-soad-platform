"""P5 part 2: the student live page (design Student-Live) in one request -- GET /me/live."""
from datetime import timedelta

from fastapi.testclient import TestClient

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.main import app
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile, SubscriptionStatus
from app.models.live import AttendanceRecord, AttendanceSource, AttendanceStatus, LiveSession
from tests.test_live_sessions import _login_student, _make_course, _make_student
from tests.test_query_counts import count_queries
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _publish
from tests.helpers import enroll

PAGE = "/api/v1/me/live"


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def _session(db, course, title, *, starts_min, minutes=90, group=None, active=True, recording=None, closed=False):
    now = utcnow()
    s = LiveSession(
        academy_id=get_default_academy_id(db), course_id=course.id, group_id=group.id if group else None, title=title,
        join_url="https://zoom.us/j/9", starts_at=now + timedelta(minutes=starts_min),
        ends_at=now + timedelta(minutes=starts_min + minutes), is_active=active, recording_url=recording,
        attendance_finalized_at=now if closed else None,
    )
    db.add(s)
    db.commit()
    return s


def _setup(db, code):
    academy_id = get_default_academy_id(db)
    course = _make_course(db)
    group = StudentGroup(academy_id=academy_id, name=f"EST بيزكس {code}", course_id=course.id, schedule_text="السبت والثلاثاء 5 م")
    other = StudentGroup(academy_id=academy_id, name=f"EST أدفانسد {code}", course_id=course.id)
    db.add_all([group, other])
    db.flush()
    user = _make_student(db, code)
    db.add(GroupMembership(group_id=group.id, user_id=user.id))
    enroll(db, user.id, course.id)
    db.commit()
    return course, group, other, user


def _record(db, session, user, status, minutes=None):
    db.add(AttendanceRecord(
        live_session_id=session.id, user_id=user.id, status=status, source=AttendanceSource.self_join,
        joined_at=session.starts_at + timedelta(minutes=minutes) if minutes is not None else None,
    ))
    db.commit()


def test_live_page_next_session_week_past_and_counts(admin_client, client, db_session):
    course, group, other, user = _setup(db_session, "TA-071001")
    day = 24 * 60
    late = _session(db_session, course, "Isolations", starts_min=-3 * day, group=group, recording="https://youtu.be/x", closed=True)
    absent = _session(db_session, course, "Linear Equations", starts_min=-2 * day, group=group, closed=True)
    _session(db_session, course, "Keywords", starts_min=-200, group=group)
    before_she_joined = _session(db_session, course, "Old Basics", starts_min=-20 * day, group=group, closed=True)
    running = _session(db_session, course, "Systems of Equations", starts_min=-5, group=group)
    soon = _session(db_session, course, "Inequalities", starts_min=2 * day, group=group)
    _session(db_session, course, "Far Away", starts_min=10 * day, group=group)
    _session(db_session, course, "Other Group", starts_min=day, group=other)
    _session(db_session, course, "Cancelled", starts_min=day, group=group, active=False)
    _record(db_session, late, user, AttendanceStatus.late, minutes=18)
    _record(db_session, absent, user, AttendanceStatus.absent)
    exam = _create_exam_via_api(admin_client, course.id, title="كويز Linear", starts_at=_iso(utcnow() + timedelta(days=3)))
    _add_text_question(admin_client, exam["id"])
    _publish(admin_client, exam["id"])

    page = _login_student(client, "TA-071001").get(PAGE)
    assert page.status_code == 200, page.text
    body = page.json()
    assert (body["group_name"], body["schedule_text"]) == (group.name, "السبت والثلاثاء 5 م")
    assert (body["late_threshold_minutes"], body["join_open_minutes"]) == (15, 10)
    assert body["next"]["id"] == running.id and body["next"]["can_join"] is True
    assert [(i["kind"], i["title"]) for i in body["week"]] == [
        ("session", "Systems of Equations"), ("session", "Inequalities"), ("exam", "كويز Linear"),
    ]
    past = [(p["title"], p["status"], p["minutes_late"], bool(p["recording_open_url"])) for p in body["past"]]
    assert past == [
        ("Keywords", "absent", None, False),  # ended, not closed yet: absent from the start
        ("Linear Equations", "absent", None, False),
        ("Isolations", "late", 18, True),
        ("Old Basics", "unmarked", None, False),  # closed before she was in the group
    ]
    assert body["past"][2]["recording_open_url"].endswith(f"/me/live-sessions/{late.id}/recording")
    assert body["attendance"] == {"present": 0, "late": 1, "absent": 2, "excused": 0}
    assert before_she_joined.id not in {body["next"]["id"]} and soon.id != running.id


def test_live_page_far_next_session_and_empty_states(client, db_session):
    course, group, _other, _user = _setup(db_session, "TA-071002")
    far = _session(db_session, course, "Next Month", starts_min=12 * 24 * 60, group=group)
    body = _login_student(client, "TA-071002").get(PAGE).json()
    assert body["next"]["id"] == far.id and body["next"]["can_join"] is False
    assert body["week"] == [] and body["past"] == []
    assert body["attendance"] == {"present": 0, "late": 0, "absent": 0, "excused": 0}


def test_live_page_roles_and_expired_subscription(admin_client, client, db_session):
    course, group, _other, user = _setup(db_session, "TA-071003")
    _session(db_session, course, "Systems", starts_min=-5, group=group)
    assert TestClient(app).get(PAGE).status_code == 401
    assert admin_client.get(PAGE).status_code == 403

    db_session.get(StudentProfile, user.id).subscription_status = SubscriptionStatus.expired
    db_session.commit()
    r = _login_student(client, "TA-071003").get(PAGE)
    assert r.status_code == 200
    body = r.json()
    assert body["next"] is None and body["week"] == [] and body["past"] == []
    assert body["group_name"] == group.name


def test_live_page_query_count_is_bounded(client, db_session, engine):
    course, group, _other, user = _setup(db_session, "TA-071004")
    for i in range(14):
        s = _session(db_session, course, f"Past {i}", starts_min=-(i + 1) * 24 * 60, group=group, closed=True)
        _record(db_session, s, user, AttendanceStatus.present, minutes=1)
    _session(db_session, course, "Now", starts_min=-5, group=group)
    student = _login_student(client, "TA-071004")
    with count_queries(engine) as statements:
        body = student.get(PAGE).json()
    assert len(body["past"]) == 10 and body["attendance"]["present"] == 14
    assert len(statements) <= 16, statements
