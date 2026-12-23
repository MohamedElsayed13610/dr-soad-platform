"""R4 (SPEC §16 D11–D12): the parent portal's own login with the child's code + the guardian phone,
one generic error, lockouts, audit, «+ ابن تاني», the per-student switch, guardian phone changes,
and parent sessions that reach only /parent/*."""

import time
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.phone import normalize_phone
from app.core.time import utcnow
from app.main import app
from app.models.audit import AuditLog
from app.models.identity import AuthSession, StudentProfile, User, UserRole
from app.models.parents import ParentLink, ParentProfile
from app.services import parent_auth
from tests.conftest import AuthedClient
from tests.test_appearance import _assistant_client

STUDENTS = "/api/v1/admin/students"
LOGIN = "/api/v1/parent/auth/login"
GENERIC = {"error": {"code": "PARENT_LOGIN_FAILED", "message": parent_auth.GENERIC_MESSAGE, "details": {}}}


@pytest.fixture(autouse=True)
def _quick_failures(monkeypatch):
    """The failure floor has its own test; the others needn't wait a quarter second per failure."""
    monkeypatch.setattr(parent_auth, "FAILURE_FLOOR_SECONDS", 0.0)


def _student(admin_client, name, guardian_phone="0100 123 4567", **extra):
    payload = {"full_name": name, "guardian_name": "أ. خالد", "guardian_relation": "الأب", "guardian_phone": guardian_phone, **extra}
    r = admin_client.post(STUDENTS, json=payload)
    assert r.status_code == 201, r.text
    return r.json()["student"]


def _try(code, phone, ip="10.0.0.1"):
    c = TestClient(app, client=(ip, 50000))
    return c, c.post(LOGIN, json={"student_code": code, "phone": phone})


def _parent(code, phone, ip="10.0.0.1"):
    c, r = _try(code, phone, ip)
    assert r.status_code == 200, r.text
    return AuthedClient(c)


def _names(parent):
    r = parent.get("/api/v1/parent/children")
    assert r.status_code == 200, r.text
    return [c["full_name"] for c in r.json()]


def test_phone_numbers_written_any_common_way():
    same = [
        "01001234567", "0100 123 4567", "+20 100-123-4567", "0020 1001234567", "(+20) 100.123.4567", "201001234567",
        "٠١٠٠١٢٣٤٥٦٧", "۰۱۰۰۱۲۳۴۵۶۷", "+٢٠ ١٠٠ ١٢٣ ٤٥٦٧", "1001234567", "\u200e0100 123 4567\u200f",
    ]
    assert {normalize_phone(p) for p in same} == {"201001234567"}
    for bad in ("", "   ", "123", "abc", "0100-12", None):
        assert normalize_phone(bad) is None, bad
    assert normalize_phone("+974 5555 1234") == "97455551234"  # not Egyptian: kept as written


def test_a_parent_logs_in_with_the_code_and_their_phone(admin_client, db_session):
    child = _student(admin_client, "يوسف خالد")
    c, r = _try(child["student_code"].lower(), "+20 100-123-4567")
    assert r.status_code == 200, r.text
    assert r.json() == {"full_name": "أ. خالد", "relation": "الأب"}
    assert c.cookies.get("parent_access_token") and not c.cookies.get("access_token")
    parent = AuthedClient(c)
    assert _names(parent) == ["يوسف خالد"]
    assert parent.get("/api/v1/parent/me").json()["full_name"] == "أ. خالد"

    row = db_session.query(ParentProfile).filter_by(phone="201001234567").one()
    assert db_session.query(ParentLink).filter_by(parent_user_id=row.user_id, student_user_id=child["id"]).count() == 1
    session = db_session.query(AuthSession).filter_by(user_id=row.user_id).one()
    assert timedelta(days=6, hours=23) < session.expires_at - utcnow() <= timedelta(days=7)
    # Logging in again reuses the account and the link.
    _parent(child["student_code"], "01001234567")
    assert db_session.query(User).filter_by(role=UserRole.parent).count() == 1
    assert db_session.query(ParentLink).count() == 1


def test_every_failure_gets_the_same_answer(admin_client, db_session):
    child = _student(admin_client, "يوسف خالد")
    no_phone = _student(admin_client, "بدون رقم", guardian_phone="")
    closed = _student(admin_client, "بوابة مقفولة", guardian_phone="01112223334")
    assert admin_client.put(f"{STUDENTS}/{closed['id']}/parent-portal", json={"enabled": False}).status_code == 200
    gone = _student(admin_client, "اتشال", guardian_phone="01223334445")
    admin_client.patch(f"{STUDENTS}/{gone['id']}", json={"is_active": False})

    cases = [
        ("DS-999999", "01001234567"),  # no such code
        (child["student_code"], "01009999999"),  # another phone
        (child["student_code"], "not a phone"),
        (no_phone["student_code"], "01001234567"),  # no guardian phone saved
        (closed["student_code"], "01112223334"),  # portal switched off
        (gone["student_code"], "01223334445"),  # student deactivated
    ]
    for i, (code, phone) in enumerate(cases):
        _, r = _try(code, phone, ip=f"10.0.1.{i}")
        assert (r.status_code, r.json()) == (401, GENERIC), (code, phone)
    audit = db_session.query(AuditLog).filter_by(action="parent.login_failed").all()
    assert len(audit) == len(cases)
    assert all("0100" not in str(a.summary) and "0111" not in str(a.summary) for a in audit)  # only the last digits


def test_failures_take_the_same_minimum_time(admin_client, db_session, monkeypatch):
    monkeypatch.setattr(parent_auth, "FAILURE_FLOOR_SECONDS", 0.25)
    child = _student(admin_client, "يوسف خالد")
    for code, phone in (("DS-999999", "01001234567"), (child["student_code"], "01009999999")):
        started = time.monotonic()
        _, r = _try(code, phone, ip="10.0.2.1")
        assert r.status_code == 401 and time.monotonic() - started >= 0.25


def test_five_failures_lock_the_ip_the_phone_and_the_code(admin_client, db_session):
    child = _student(admin_client, "يوسف خالد")
    other = _student(admin_client, "سلمى", guardian_phone="01112223334")
    locked = {"code": "PARENT_LOGIN_LOCKED", "message": parent_auth.LOCKED_MESSAGE}

    # The code: five wrong phones from five places, then even the right phone waits.
    for i in range(5):
        assert _try(child["student_code"], f"0100000000{i}", ip=f"10.1.0.{i}")[1].status_code == 401
    r = _try(child["student_code"], "01001234567", ip="10.1.0.99")[1]
    assert r.status_code == 429 and {k: r.json()["error"][k] for k in locked} == locked and int(r.headers["retry-after"]) > 800

    # The phone: five codes with one phone.
    for i in range(5):
        assert _try(f"DS-90000{i}", "01112223334", ip=f"10.2.0.{i}")[1].status_code == 401
    assert _try(other["student_code"], "01112223334", ip="10.2.0.99")[1].status_code == 429

    # The IP: five different tries from one place.
    for i in range(5):
        assert _try(f"DS-80000{i}", f"0155555555{i}", ip="10.3.0.1")[1].status_code == 401
    assert _try(other["student_code"], "01112223334", ip="10.3.0.1")[1].status_code == 429


def test_add_another_child_only_with_the_same_guardian_phone(admin_client, db_session):
    first = _student(admin_client, "يوسف خالد")
    sister = _student(admin_client, "سارة خالد", guardian_phone="+20 100 123 4567")
    stranger = _student(admin_client, "طالب تاني", guardian_phone="01112223334")
    parent = _parent(first["student_code"], "01001234567")

    r = parent.post("/api/v1/parent/children", json={"student_code": sister["student_code"]})
    assert r.status_code == 200, r.text
    assert [c["full_name"] for c in r.json()] == ["يوسف خالد", "سارة خالد"]
    again = parent.post("/api/v1/parent/children", json={"student_code": sister["student_code"].lower()})
    assert (again.status_code, again.json()["error"]["message"]) == (409, parent_auth.ALREADY_ADDED_MESSAGE)
    assert db_session.query(ParentLink).count() == 2

    for code in (stranger["student_code"], "DS-999999"):
        r = parent.post("/api/v1/parent/children", json={"student_code": code})
        assert (r.status_code, r.json()["error"]["message"]) == (422, parent_auth.ADD_CHILD_MESSAGE), code
    assert _names(parent) == ["يوسف خالد", "سارة خالد"]
    assert db_session.query(AuditLog).filter_by(action="parent.add_child_failed").count() == 2


def test_the_switch_on_the_student_file(admin_client, db_session):
    child = _student(admin_client, "يوسف خالد")
    url = f"{STUDENTS}/{child['id']}/parent-portal"
    status = admin_client.get(url).json()
    assert (status["enabled"], status["phone_ok"], status["open"], status["has_logged_in"]) == (True, True, True, False)
    parent = _parent(child["student_code"], "01001234567")
    assert admin_client.get(url).json()["has_logged_in"] is True
    assert admin_client.get(f"{STUDENTS}/{child['id']}/overview").json()["parent_portal"]["open"] is True

    off = admin_client.put(url, json={"enabled": False})
    assert off.status_code == 200 and (off.json()["enabled"], off.json()["open"]) == (False, False)
    assert _names(parent) == []  # a parent already in sees the child no more
    assert parent.get(f"/api/v1/parent/overview?child_id={child['id']}").status_code == 404
    assert _try(child["student_code"], "01001234567", ip="10.4.0.1")[1].status_code == 401
    # Adding the hidden child again says what any mismatch says (not "already added").
    assert parent.post("/api/v1/parent/children", json={"student_code": child["student_code"]}).status_code == 422
    assert admin_client.put(url, json={"enabled": True}).json()["open"] is True
    assert _names(parent) == ["يوسف خالد"]

    assistant = _assistant_client(db_session)
    assert assistant.put(url, json={"enabled": False}).status_code == 200  # assistants manage students
    no_phone = _student(admin_client, "بدون رقم", guardian_phone="")
    assert admin_client.get(f"{STUDENTS}/{no_phone['id']}/parent-portal").json() == {
        "enabled": True, "phone_ok": False, "open": False, "has_logged_in": False, "last_login_at": None,
    }
    assert db_session.query(AuditLog).filter(AuditLog.action.in_(["parent.portal.on", "parent.portal.off"])).count() == 3


def test_changing_the_guardian_phone_unlinks_the_old_parent(admin_client, db_session):
    child = _student(admin_client, "يوسف خالد")
    old = _parent(child["student_code"], "01001234567")
    assert admin_client.patch(f"{STUDENTS}/{child['id']}", json={"guardian_phone": "0111 222 3334"}).status_code == 200
    assert db_session.query(ParentLink).count() == 0
    assert _names(old) == []
    new = _parent(child["student_code"], "01112223334")
    assert _names(new) == ["يوسف خالد"]
    # Writing the same number another way keeps the link.
    admin_client.patch(f"{STUDENTS}/{child['id']}", json={"guardian_phone": "+20 111 222 3334"})
    assert _names(new) == ["يوسف خالد"]


def test_a_parent_session_reaches_only_the_parent_portal(admin_client, client, db_session):
    child = _student(admin_client, "يوسف خالد")
    parent = _parent(child["student_code"], "01001234567")
    for path in ("/api/v1/auth/me", "/api/v1/me/dashboard", STUDENTS, f"{STUDENTS}/{child['id']}/notes"):
        assert parent.get(path).status_code == 401, path
    # Admin and student sessions are not parent sessions.
    assert admin_client.get("/api/v1/parent/children").status_code == 401
    assert TestClient(app).get("/api/v1/parent/children").status_code == 401
    # The shared login no longer takes parents, by phone or otherwise.
    assert TestClient(app).post("/api/v1/auth/login", json={"identifier": "01001234567", "password": "whatever-123"}).status_code == 401

    # A student and a parent can be signed in side by side in one browser.
    c = TestClient(app, client=("10.5.0.1", 50000))
    assert admin_client.post(f"{STUDENTS}/{child['id']}/reset-password", json={"password": "Student123!x"}).status_code == 200
    assert c.post("/api/v1/auth/login", json={"identifier": child["student_code"], "password": "Student123!x"}).status_code == 200
    assert c.post(LOGIN, json={"student_code": child["student_code"], "phone": "01001234567"}).status_code == 200
    both = AuthedClient(c)
    assert both.get("/api/v1/auth/me").json()["role"] == "student"
    assert _names(both) == ["يوسف خالد"]
    assert both.post("/api/v1/parent/auth/logout").status_code == 204
    assert both.get("/api/v1/parent/children").status_code == 401
    assert both.get("/api/v1/auth/me").status_code == 200  # the student's session stays


def test_an_old_phone_and_password_session_ends(admin_client, db_session):
    from app.core.security import hash_password
    from app.services.auth_service import ACCESS_COOKIE, REFRESH_COOKIE, issue_session

    old = User(academy_id=db_session.get(User, admin_client.get("/api/v1/auth/me").json()["id"]).academy_id, role=UserRole.parent,
               full_name="ولي أمر قديم", password_hash=hash_password("OldParent123!"))
    db_session.add(old)
    db_session.flush()
    db_session.add(ParentProfile(user_id=old.id, phone="201007770000"))
    db_session.commit()

    class _Req:
        client = None
        headers = {}

    tokens = issue_session(db_session, old, _Req(), remember=True)
    c = TestClient(app)
    c.cookies.set(ACCESS_COOKIE, tokens.access_token)
    c.cookies.set(REFRESH_COOKIE, tokens.refresh_token, path="/api/v1/auth")
    c.cookies.set("csrf_token", tokens.csrf_token)
    authed = AuthedClient(c)
    assert authed.get("/api/v1/auth/me").status_code == 401
    assert authed.get("/api/v1/parent/children").status_code == 401
    r = authed.post("/api/v1/auth/refresh")
    assert r.status_code == 401
    db_session.expire_all()
    assert all(s.revoked_at is not None for s in db_session.query(AuthSession).filter_by(user_id=old.id))


def test_the_parent_refresh_and_the_overview_scope(admin_client, db_session):
    mine = _student(admin_client, "يوسف خالد")
    other = _student(admin_client, "طالب تاني", guardian_phone="01112223334")
    parent = _parent(mine["student_code"], "01001234567")
    r = parent.post("/api/v1/parent/auth/refresh")
    assert r.status_code == 200, r.text
    assert _names(parent) == ["يوسف خالد"]
    for wrong in (other["id"], 999999):
        assert parent.get(f"/api/v1/parent/overview?child_id={wrong}").status_code == 404
        assert parent.get(f"/api/v1/parent/report?child_id={wrong}").status_code == 404
    assert TestClient(app).post("/api/v1/parent/auth/refresh").status_code in (401, 403)


def test_migration_0025_round_trip(db_session, engine):
    from alembic import command
    from sqlalchemy import inspect

    from tests.conftest import _alembic_config

    db_session.close()
    command.downgrade(_alembic_config(), "0024")
    try:
        assert "parent_portal_enabled" not in {c["name"] for c in inspect(engine).get_columns("student_profiles")}
    finally:
        command.upgrade(_alembic_config(), "head")
    assert "parent_portal_enabled" in {c["name"] for c in inspect(engine).get_columns("student_profiles")}
    assert StudentProfile.__tablename__ == "student_profiles"
