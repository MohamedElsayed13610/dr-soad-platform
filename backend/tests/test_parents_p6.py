"""P6 part 1: parent accounts and teacher notes. Since Phase R4 the parent logs in with the child's
code + the guardian phone (tests/test_parent_login_r4.py covers that login in full)."""
from fastapi.testclient import TestClient

from app.main import app
from app.models.identity import User, UserRole
from app.services import parents as parents_svc
from tests.test_appearance import _assistant_client, _authed
from tests.helpers import enroll
from tests.test_parent_login_r4 import _parent

STUDENTS = "/api/v1/admin/students"


def _new_student(admin_client, name, guardian_phone="", **extra):
    payload = {"full_name": name, "guardian_name": "أ. خالد", "guardian_relation": "الأب", "guardian_phone": guardian_phone, **extra}
    return admin_client.post(STUDENTS, json=payload)


def test_siblings_share_one_parent_account(admin_client, db_session):
    first = _new_student(admin_client, "يوسف خالد", "0100 123 4567")
    assert first.status_code == 201, first.text
    body = first.json()
    assert "parent_code" not in body and "parent_phone" not in body  # no generated parent code any more
    parent = _parent(body["student"]["student_code"], "+20 100-123-4567")
    assert [c["full_name"] for c in parent.get("/api/v1/parent/children").json()] == ["يوسف خالد"]

    # A sibling with the same number: logging in with their code reaches the same account.
    second = _new_student(admin_client, "سارة خالد", "01001234567").json()
    again = _parent(second["student"]["student_code"], "01001234567")
    assert [c["full_name"] for c in again.get("/api/v1/parent/children").json()] == ["يوسف خالد", "سارة خالد"]
    assert db_session.query(User).filter_by(role=UserRole.parent).count() == 1
    overview = admin_client.get(f"{STUDENTS}/{second['student']['id']}/overview").json()["parent_portal"]
    assert overview["enabled"] and overview["open"] and overview["has_logged_in"]


def test_the_old_code_endpoints_and_invite_are_gone(admin_client, db_session):
    student = _new_student(admin_client, "نور أحمد", "01112223334", parent_portal=True).json()["student"]
    url = f"{STUDENTS}/{student['id']}/parent-portal"
    assert admin_client.post(url, json={"phone": "01112223334"}).status_code == 405
    assert admin_client.post(f"{url}/reset").status_code in (404, 405)
    assert admin_client.delete(url).status_code == 405
    assert db_session.query(User).filter_by(role=UserRole.parent).count() == 0  # adding a student makes no account


def test_parent_routes_are_parent_only(admin_client, client, db_session):
    body = _new_student(admin_client, "كريم", "01234567890").json()
    parent = _parent(body["student"]["student_code"], "01234567890")
    assert TestClient(app).get("/api/v1/parent/children").status_code == 401
    assert admin_client.get("/api/v1/parent/children").status_code == 401
    student = _authed(body["student"]["student_code"], body["generated_password"])
    assert student.get("/api/v1/parent/children").status_code == 401
    # A parent can't use student or admin routes.
    assert parent.get("/api/v1/me/dashboard").status_code == 401
    assert parent.get(STUDENTS).status_code == 401
    assert parent.get(f"{STUDENTS}/{body['student']['id']}/notes").status_code == 401


def test_teacher_notes_and_parent_visibility(admin_client, db_session):
    student = _new_student(admin_client, "سلمى حسن").json()["student"]
    notes = f"{STUDENTS}/{student['id']}/notes"
    a = admin_client.post(notes, json={"body": "محتاجة تراجع Equation of Line", "visible_to_parent": False})
    assert a.status_code == 201, a.text
    b = admin_client.post(notes, json={"body": "ممتازة في الجبر", "visible_to_parent": True}).json()
    assistant = _assistant_client(db_session)
    c = assistant.post(notes, json={"body": "اتكلمت مع ولي الأمر"})
    assert c.status_code == 201 and c.json()["created_by_name"] == "Assistant"

    listed = admin_client.get(f"{STUDENTS}/{student['id']}/overview").json()["notes"]
    assert [n["body"] for n in listed] == ["اتكلمت مع ولي الأمر", "ممتازة في الجبر", "محتاجة تراجع Equation of Line"]
    assert [n.body for n in parents_svc.list_notes(db_session, student["id"], parent_only=True)] == ["ممتازة في الجبر"]

    patched = admin_client.patch(f"/api/v1/admin/notes/{a.json()['id']}", json={"visible_to_parent": True})
    assert patched.json()["visible_to_parent"] is True
    assert admin_client.delete(f"/api/v1/admin/notes/{b['id']}").status_code == 204
    assert admin_client.delete(f"/api/v1/admin/notes/{b['id']}").status_code == 404
    assert len(admin_client.get(notes).json()) == 2


def test_migration_0021_round_trip(db_session, engine):
    from alembic import command as alembic_command
    from sqlalchemy import text

    from tests.conftest import _alembic_config

    db_session.add(User(academy_id=1, role=UserRole.parent, full_name="P", password_hash="x"))
    db_session.commit()
    db_session.close()
    cfg = _alembic_config()
    labels = text("SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'user_role' ORDER BY e.enumsortorder")
    tables = text("SELECT to_regclass('parent_links') IS NOT NULL, to_regclass('student_notes') IS NOT NULL")
    alembic_command.downgrade(cfg, "0020")
    try:
        with engine.connect() as conn:
            assert [r[0] for r in conn.execute(labels)] == ["admin", "student"]
            assert tuple(conn.execute(tables).one()) == (False, False)
    finally:
        alembic_command.upgrade(cfg, "head")
    with engine.connect() as conn:
        assert "parent" in [r[0] for r in conn.execute(labels)]
        assert tuple(conn.execute(tables).one()) == (True, True)


def test_parent_overview_is_scoped_and_shows_only_shared_notes(admin_client, db_session, engine):

    from app.core.time import to_cairo, utcnow
    from app.db.scope import get_default_academy_id
    from app.models.exams import AttemptStatus, ExamAttempt
    from app.models.groups import StudentGroup
    from app.models.live import AttendanceStatus
    from tests.test_groups_p1 import _course
    from tests.test_live_page_p5 import _record, _session
    from tests.test_query_counts import count_queries
    from tests.test_student_exams import _create_exam_via_api

    course = _course(db_session, "EST I", lessons=2)
    group = StudentGroup(academy_id=get_default_academy_id(db_session), name="EST بيزكس P6", course_id=course.id, schedule_text="السبت 5 م")
    db_session.add(group)
    db_session.commit()
    created = _new_student(admin_client, "يوسف خالد", "01005556667", group_ids=[group.id]).json()
    child_id = created["student"]["id"]
    admin_client.patch(f"{STUDENTS}/{child_id}", json={"admin_notes": "ملاحظة سرية للإدارة"})
    other = _new_student(admin_client, "طالب تاني", "01112227777").json()


    enroll(db_session, child_id, course.id)
    db_session.commit()
    child = db_session.get(User, child_id)
    missed = _session(db_session, course, "Linear Equations", starts_min=-3 * 24 * 60, group=group, recording="https://youtu.be/x", closed=True)
    came = _session(db_session, course, "Functions", starts_min=-100, group=group, closed=True)
    _record(db_session, missed, child, AttendanceStatus.absent)
    _record(db_session, came, child, AttendanceStatus.late, minutes=17)
    exam = _create_exam_via_api(admin_client, course.id, title="Quiz · Linear Equations")
    now = utcnow()
    db_session.add(ExamAttempt(
        exam_id=exam["id"], user_id=child_id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now,
        score_points=17, total_points=20, percentage=85, passed=True,
    ))
    db_session.commit()
    notes = f"{STUDENTS}/{child_id}/notes"
    admin_client.post(notes, json={"body": "ممتاز في الجبر", "visible_to_parent": True})
    admin_client.post(notes, json={"body": "داخلي بس", "visible_to_parent": False})

    parent = _parent(created["student"]["student_code"], "01005556667")
    with count_queries(engine) as statements:
        response = parent.get(f"/api/v1/parent/overview?child_id={child_id}")
    assert response.status_code == 200, response.text
    assert len(statements) <= 45, len(statements)
    body = response.json()
    assert body["child"]["full_name"] == "يوسف خالد" and [c["id"] for c in body["children"]] == [child_id]
    assert (body["group_name"], body["schedule_text"], body["stage"], body["track"]) == ("EST بيزكس P6", "السبت 5 م", "basics", "est")
    month = to_cairo(now).strftime("%Y-%m")
    in_month = [s for s in (missed, came) if to_cairo(s.starts_at).strftime("%Y-%m") == month]
    assert body["month_total"] == len(in_month) and body["month_attended"] == int(came in in_month)
    assert body["month_absent"] == int(missed in in_month)
    assert body["last_absence"]["title"] == "Linear Equations" and body["last_absence"]["has_recording"] is True
    assert [s["status"] for s in body["sessions"]] == ["late", "absent"]
    assert [(e["title"], e["percentage"]) for e in body["exams"]] == [("Quiz · Linear Equations", 85)]
    assert [n["body"] for n in body["notes"]] == ["ممتاز في الجبر"]
    assert "سرية" not in response.text and "داخلي بس" not in response.text
    assert body["subscription_status"] == "active"

    # Another family's child and a missing id look the same.
    for wrong in (other["student"]["id"], 999999):
        r = parent.get(f"/api/v1/parent/overview?child_id={wrong}")
        assert r.status_code == 404 and r.json()["error"]["code"] == "CHILD_NOT_FOUND"
    assert parent.get("/api/v1/parent/overview").json()["child"]["id"] == child_id  # default: the first child
    assert admin_client.get("/api/v1/parent/overview").status_code == 401
