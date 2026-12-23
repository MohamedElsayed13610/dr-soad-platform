"""Phase 8: /me/dashboard (ARCHITECTURE.md §5.2). The points, leaderboard and calendar parts were
removed in P0.5 (tests/test_cleanup_p05.py checks they stay gone)."""

from datetime import timedelta

from starlette.testclient import TestClient

from app.core.search import normalize_search_text
from app.core.security import hash_password
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.main import app as fastapi_app
from app.models.courses import Course, CourseAccent, Lesson, Section
from app.models.identity import StudentProfile, SubscriptionStatus, User, UserRole
from tests.helpers import enroll, complete_lesson


def _make_course(db_session, title="SAT Math"):
    academy_id = get_default_academy_id(db_session)
    course = Course(academy_id=academy_id, title=title, title_search=normalize_search_text(title), accent=CourseAccent.blue, is_published=True)
    db_session.add(course)
    db_session.commit()
    return course


def _make_student(db_session, code, subscription=SubscriptionStatus.active, expires_in_days=None):
    academy_id = get_default_academy_id(db_session)
    user = User(academy_id=academy_id, role=UserRole.student, full_name=f"طالب {code}", full_name_search=normalize_search_text(f"طالب {code}"), student_code=code, password_hash=hash_password("Whatever123!"))
    db_session.add(user)
    db_session.flush()
    expires_at = (utcnow() - timedelta(days=1)) if expires_in_days and expires_in_days < 0 else ((utcnow() + timedelta(days=expires_in_days)) if expires_in_days else None)
    db_session.add(StudentProfile(user_id=user.id, subscription_status=subscription, subscription_expires_at=expires_at))
    db_session.commit()
    return user


def _login_student(code, password="Whatever123!"):
    from tests.conftest import AuthedClient

    student_client = TestClient(fastapi_app)
    response = student_client.post("/api/v1/auth/login", json={"identifier": code, "password": password})
    assert response.status_code == 200, response.text
    return AuthedClient(student_client)


def _enroll(db_session, student, course):
    enroll(db_session, student.id, course.id)
    db_session.commit()


# ------------------------------------------------------------------------------------ dashboard ----

def test_dashboard_returns_courses_without_points(admin_client, db_session):
    course = _make_course(db_session)
    section = Section(course_id=course.id, title="Sec", position=1)
    db_session.add(section)
    db_session.flush()
    lesson = Lesson(section_id=section.id, title="L1", duration_minutes=10, position=1)
    db_session.add(lesson)
    db_session.commit()

    student = _make_student(db_session, "TA-080001")
    _enroll(db_session, student, course)
    student_client = _login_student(student.student_code)

    complete_lesson(db_session, student.id, lesson.id)
    db_session.commit()

    dashboard = student_client.get("/api/v1/me/dashboard")
    assert dashboard.status_code == 200, dashboard.text
    body = dashboard.json()
    assert body["access_blocked"] is None
    assert len(body["courses"]) == 1
    assert body["courses"][0]["id"] == course.id
    # No automatic points (P0.5): finishing a lesson awards nothing. Access only comes through a
    # group now (SPEC §16 D2), so the group points card is there, at zero.
    assert "course_ranks" not in body
    assert body["points"]["points"] == 0


def test_dashboard_blocked_for_expired_external_subscription(admin_client, db_session):
    course = _make_course(db_session)
    student = _make_student(db_session, "TA-080002", subscription=SubscriptionStatus.active, expires_in_days=-1)
    _enroll(db_session, student, course)
    student_client = _login_student(student.student_code)

    dashboard = student_client.get("/api/v1/me/dashboard")
    assert dashboard.status_code == 200, dashboard.text
    body = dashboard.json()
    assert body["access_blocked"] == {"reason": "subscription_expired"}
    assert body["courses"] == []


def test_continue_points_to_the_first_unfinished_lesson_of_her_stage(admin_client, db_session):
    """PHASE-R R6 «كمّل»: the next lesson notebook, in the «الدروس» order; none once all are seen."""
    from tests.test_lesson_watch_r2 import _course_row, _lesson, _stage_student

    student, own, _basics, client = _stage_student(admin_client, db_session, "DS-080601")
    course = _course_row(db_session, own)
    first = _lesson(db_session, course, "Linear Equations")
    second = _lesson(db_session, course, "Quadratics")
    db_session.commit()

    body = client.get("/api/v1/me/dashboard").json()
    assert (body["next_lesson"]["id"], body["next_lesson"]["number"], body["next_lesson"]["state"]) == (first.id, 1, "new")
    assert (body["lessons_seen"], body["lessons_total"]) == (0, 2)

    complete_lesson(db_session, student.id, first.id)
    db_session.commit()
    body = client.get("/api/v1/me/dashboard").json()
    assert (body["next_lesson"]["id"], body["next_lesson"]["title"], body["lessons_seen"]) == (second.id, "Quadratics", 1)

    complete_lesson(db_session, student.id, second.id)
    db_session.commit()
    body = client.get("/api/v1/me/dashboard").json()
    assert body["next_lesson"] is None and (body["lessons_seen"], body["lessons_total"]) == (2, 2)


def test_my_profile_is_her_own_file(admin_client, db_session):
    """PHASE-R R6 `/profile`: name, code, group, stage and phones, her own only; staff can't use it."""
    from tests.test_lesson_watch_r2 import _stage_student

    loner = _make_student(db_session, "DS-080611")
    body = _login_student(loner.student_code).get("/api/v1/me/profile").json()
    assert (body["group_name"], body["stage_label"], body["subscription_status"]) == (None, None, "active")

    student, _own, _basics, client = _stage_student(admin_client, db_session, "DS-080612")
    profile = db_session.get(StudentProfile, student.id)
    profile.guardian_phone, profile.phone, profile.address = "01001234567", "01112223334", "Nasr City"
    db_session.commit()
    body = client.get("/api/v1/me/profile").json()
    assert body["full_name"] == student.full_name and body["student_code"] == "DS-080612"
    assert (body["group_name"], body["stage_label"]) == ("G DS-080612", "EST · بيزكس")
    assert (body["guardian_phone"], body["phone"], body["address"]) == ("01001234567", "01112223334", "Nasr City")
    assert body["group_color"] in range(8)
    assert admin_client.get("/api/v1/me/profile").status_code == 403
