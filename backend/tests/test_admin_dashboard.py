"""Phase 9: GET /admin/dashboard -- every number is a real aggregate over seeded data, not a
placeholder."""

from datetime import timedelta

from app.core.search import normalize_search_text
from app.core.security import hash_password
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.courses import Course, CourseAccent
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile, SubscriptionStatus, User, UserRole
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from tests.helpers import enroll


def _make_course(db_session, title="Course A", published=True):
    academy_id = get_default_academy_id(db_session)
    course = Course(academy_id=academy_id, title=title, title_search=normalize_search_text(title), accent=CourseAccent.blue, is_published=published)
    db_session.add(course)
    db_session.commit()
    return course


def _make_student(db_session, code, *, subscription=SubscriptionStatus.active):
    academy_id = get_default_academy_id(db_session)
    user = User(academy_id=academy_id, role=UserRole.student, full_name=f"Student {code}", full_name_search=normalize_search_text(f"Student {code}"), student_code=code, password_hash=hash_password("Whatever123!"))
    db_session.add(user)
    db_session.flush()
    db_session.add(StudentProfile(user_id=user.id, subscription_status=subscription))
    db_session.commit()
    return user


def test_admin_dashboard_counts_students_courses_and_groups(admin_client, db_session):
    course = _make_course(db_session, published=True)
    _make_course(db_session, title="Draft Course", published=False)
    group = StudentGroup(academy_id=get_default_academy_id(db_session), name="Group A")
    db_session.add(group)
    db_session.commit()

    active_student = _make_student(db_session, "TA-090001")
    expired_student = _make_student(db_session, "TA-090002", subscription=SubscriptionStatus.expired)
    for student in (active_student, expired_student):
        db_session.add(GroupMembership(group_id=group.id, user_id=student.id))
        enroll(db_session, student.id, course.id)  # granted on Group A
    db_session.commit()

    response = admin_client.get("/api/v1/admin/dashboard")
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["students"]["total"] == 2
    assert body["students"]["active"] == 2
    assert body["students"]["by_subscription"]["expired"] == 1
    assert body["courses"]["total"] == 2
    assert body["courses"]["published"] == 1
    assert body["courses"]["unpublished"] == 1
    assert body["groups"]["total"] == 1
    assert any(w["code"] == "subscriptions_expired" for w in body["warnings"])


def test_admin_dashboard_reports_live_and_upcoming_sessions(admin_client, db_session):
    course = _make_course(db_session)
    academy_id = get_default_academy_id(db_session)
    now = utcnow()
    live_now = LiveSession(
        academy_id=academy_id, course_id=course.id, title="Live now", provider="Zoom", join_url="https://zoom.example/1",
        starts_at=now - timedelta(minutes=10), ends_at=now + timedelta(minutes=20),
    )
    upcoming = LiveSession(
        academy_id=academy_id, course_id=course.id, title="Upcoming", provider="Zoom", join_url="https://zoom.example/2",
        starts_at=now + timedelta(days=2), ends_at=now + timedelta(days=2, hours=1),
    )
    db_session.add_all([live_now, upcoming])
    db_session.commit()

    response = admin_client.get("/api/v1/admin/dashboard")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["sessions"]["live_now"] == 1
    assert body["sessions"]["upcoming_7d"] == 1
    assert body["sessions"]["next"] is not None


def test_admin_dashboard_requires_admin(client, db_session):
    _make_student(db_session, "TA-090010")
    response = client.post("/api/v1/auth/login", json={"identifier": "TA-090010", "password": "Whatever123!"})
    assert response.status_code == 200
    response = client.get("/api/v1/admin/dashboard")
    assert response.status_code == 403


def test_admin_home_today_open_exams_needs_and_latest_results(admin_client, db_session):
    """PHASE-R R6 admin home: today's sessions, exams open now with solved / eligible, the groups,
    «محتاجين منك دلوقتي» (attendance to close, subscriptions, no group, students under 50 %, a
    dropped last exam) and the latest results -- still one request."""
    academy_id = get_default_academy_id(db_session)
    course = _make_course(db_session)
    group = StudentGroup(academy_id=academy_id, name="Group H", name_search="group h", course_id=course.id, color_key=3)
    db_session.add(group)
    db_session.flush()
    weak, dropped, fine = (_make_student(db_session, code) for code in ("TA-091001", "TA-091002", "TA-091003"))
    loner = _make_student(db_session, "TA-091004")  # no group
    for s in (weak, dropped, fine):
        db_session.add(GroupMembership(group_id=group.id, user_id=s.id))
    enroll(db_session, weak.id, course.id)  # the grant on Group H

    now = utcnow()
    today = LiveSession(academy_id=academy_id, course_id=course.id, group_id=group.id, title="Today class", provider="Zoom",
                        join_url="https://zoom.example/t", starts_at=now, ends_at=now + timedelta(hours=1))
    ended = LiveSession(academy_id=academy_id, course_id=course.id, title="Old class", provider="Zoom",
                        join_url="https://zoom.example/o", starts_at=now - timedelta(days=3), ends_at=now - timedelta(days=3) + timedelta(hours=1))
    db_session.add_all([today, ended])
    db_session.flush()
    db_session.add_all([
        AttendanceRecord(live_session_id=ended.id, user_id=fine.id, status=AttendanceStatus.absent),
        AttendanceRecord(live_session_id=ended.id, user_id=dropped.id, status=AttendanceStatus.present),
    ])
    old_exam = Exam(academy_id=academy_id, course_id=course.id, title="Quiz Old", is_published=True, ends_at=now - timedelta(days=1))
    open_exam = Exam(academy_id=academy_id, course_id=course.id, title="Quiz Open", is_published=True, ends_at=now + timedelta(days=2))
    db_session.add_all([old_exam, open_exam])
    db_session.flush()
    for exam, student, pct, days in ((old_exam, dropped, 90, 2), (open_exam, dropped, 70, 1), (open_exam, weak, 40, 0)):
        at = now - timedelta(days=days)
        db_session.add(ExamAttempt(exam_id=exam.id, user_id=student.id, status=AttemptStatus.submitted, started_at=at,
                                   expires_at=at, submitted_at=at, percentage=pct))
    db_session.commit()

    body = admin_client.get("/api/v1/admin/dashboard").json()

    assert [(s["title"], s["group_name"], s["group_color"]) for s in body["today"]] == [("Today class", "Group H", 3)]
    assert [(e["title"], e["solved"], e["eligible"]) for e in body["open_exams"]] == [("Quiz Open", 2, 3)]
    assert [(g["name"], g["members_count"], g["color_key"]) for g in body["groups_preview"]] == [("Group H", 3, 3)]

    needs = {(n["code"], n["title"]): n for n in body["needs"]}
    assert needs[("attendance", "اقفلي الحضور")]["href"] == f"/admin/attendance/{ended.id}"
    assert needs[("no_group", "طلاب لسه مش في جروب")]["count"] == 1
    students = [(n["title"], n["detail"], n["href"]) for n in body["needs"] if n["code"] == "student"]
    assert students == [
        (weak.full_name, "المتوسط 40%", f"/admin/students/{weak.id}"),
        (fine.full_name, "الحضور 0%", f"/admin/students/{fine.id}"),
        (dropped.full_name, "آخر امتحان نزل 20", f"/admin/students/{dropped.id}"),
    ]
    assert loner.full_name not in [n["title"] for n in body["needs"]]

    assert [(r["student_name"], r["exam_title"], r["percentage"], r["group_color"]) for r in body["latest_results"]] == [
        (weak.full_name, "Quiz Open", 40, 3), (dropped.full_name, "Quiz Open", 70, 3), (dropped.full_name, "Quiz Old", 90, 3),
    ]

    listed = admin_client.get("/api/v1/admin/students", params={"no_group": True}).json()
    assert [row["student_code"] for row in listed["items"]] == ["TA-091004"]
