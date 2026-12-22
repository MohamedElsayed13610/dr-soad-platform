"""P-SEC part 1 (docs/dr-soad/SECURITY.md): rate limits, brute-force limits, session revocation,
CSRF/Origin on logout and unsafe requests, API security headers, auth audit events."""

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api.v1 import auth as auth_routes
from app.core import rate_limit
from app.core.rate_limit import MemoryStore, Policy, classify
from app.main import app
from app.models.audit import AuditLog
from app.models.identity import User
from tests.conftest import AuthedClient
from tests.test_courses import _make_student

PASSWORD = "Whatever123!"


def _login(client, identifier, password=PASSWORD, remember=False):
    return client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password, "remember": remember})


def _actions(db_session) -> list[str]:
    db_session.expire_all()
    return [row.action for row in db_session.scalars(select(AuditLog).order_by(AuditLog.id))]


# ------------------------------------------------------------------------- limiter ----

def test_memory_store_evicts_expired_and_caps_keys():
    store = MemoryStore(max_keys=3, sweep_every=1000)
    for n in range(10):
        store.hit(f"k{n}", 60, now=0.0)
    assert len(store) <= 3  # oldest keys dropped once the cap is reached
    assert store.peek("k9", 1.0)[0] == 1

    store = MemoryStore(max_keys=100, sweep_every=5)
    store.hit("old", 1, now=0.0)
    store.hit("new", 60, now=10.0)  # sweep runs: "old"'s 1 s window is long over
    assert store.peek("old", 10.0) == (0, 0.0)
    assert len(store) == 1

    count, reset_in = store.hit("new", 60, now=20.0)
    assert count == 2 and 49 <= reset_in <= 50


def test_requests_are_classified():
    assert classify("GET", "/api/v1/public/branding").name == "public"
    assert classify("POST", "/api/v1/auth/refresh").name == "refresh"
    assert classify("GET", "/api/v1/me/dashboard").name == "read"
    assert classify("POST", "/api/v1/admin/groups").name == "write"
    assert classify("PUT", "/api/v1/me/attempts/5/answers").name == "exam"
    assert classify("POST", "/api/v1/me/exams/3/start").name == "exam"
    assert classify("POST", "/api/v1/admin/files").name == "upload"
    assert classify("POST", "/api/v1/admin/exams/2/question-images").name == "upload"
    assert classify("GET", "/api/v1/admin/students/export.xlsx").name == "export"
    assert classify("GET", "/api/v1/admin/reports/students/4.pdf").name == "export"


def test_every_api_request_is_limited_with_retry_after(client, monkeypatch):
    monkeypatch.setitem(rate_limit.POLICIES, "public", Policy("public", None, (3, 60.0)))
    for _ in range(3):
        assert client.get("/api/v1/public/branding").status_code == 200
    limited = client.get("/api/v1/public/branding")
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
    assert 1 <= int(limited.headers["retry-after"]) <= 60
    assert limited.headers["content-security-policy"].startswith("default-src 'none'")


def test_logged_in_requests_are_limited_per_user(client, db_session, monkeypatch):
    _make_student(db_session, code="DS-960001")
    monkeypatch.setitem(rate_limit.POLICIES, "read", Policy("read", (2, 60.0), (1000, 60.0)))
    assert _login(client, "DS-960001").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 429


# --------------------------------------------------------------------------- login ----

def test_wrong_passwords_block_that_identifier_and_ip_without_locking_the_account(client, db_session, monkeypatch):
    student = _make_student(db_session, code="DS-960010")
    monkeypatch.setattr(auth_routes, "LOGIN_PER_IDENTIFIER", (100, 60.0))  # isolate the failure counter
    for _ in range(5):
        assert _login(client, "DS-960010", "wrong-password").status_code == 401
    blocked = _login(client, " ds-960010 ", PASSWORD)  # spacing/case can't reset the counter
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "LOGIN_TEMPORARILY_BLOCKED"
    assert int(blocked.headers["retry-after"]) > 60

    db_session.refresh(student)
    assert student.locked_until is None  # the account itself stays usable from elsewhere
    actions = _actions(db_session)
    assert actions.count("auth.login_failed") == 5


def test_successful_login_is_audited_and_clears_failures(client, db_session, monkeypatch):
    _make_student(db_session, code="DS-960011")
    monkeypatch.setattr(auth_routes, "LOGIN_PER_IDENTIFIER", (100, 60.0))
    for _ in range(4):
        _login(client, "DS-960011", "wrong-password")
    assert _login(client, "DS-960011").status_code == 200
    for _ in range(4):  # counter was reset by the success
        assert _login(client, "DS-960011", "wrong-password").status_code == 401
    assert "auth.login" in _actions(db_session)


def test_unknown_account_still_runs_a_password_hash(client, monkeypatch):
    from app.services import auth_service

    calls = []
    real = auth_service.verify_password
    monkeypatch.setattr(auth_service, "verify_password", lambda pw, h: calls.append(1) or real(pw, h))
    assert _login(client, "DS-999999", "whatever-password").status_code == 401
    assert calls == [1]


# ----------------------------------------------------------------- change password ----

def test_change_password_is_limited_and_keeps_session_only_logins(client, db_session):
    _make_student(db_session, code="DS-960020")
    assert _login(client, "DS-960020", remember=False).status_code == 200
    authed = AuthedClient(client)
    for _ in range(4):
        wrong = authed.post("/api/v1/auth/change-password", json={"current_password": "not-it-123", "new_password": "NewPass123!"})
        assert wrong.status_code == 422
    ok = authed.post("/api/v1/auth/change-password", json={"current_password": PASSWORD, "new_password": "NewPass123!"})
    assert ok.status_code == 200, ok.text
    refresh_cookie = next(h for h in ok.headers.get_list("set-cookie") if h.startswith("refresh_token="))
    assert "max-age" not in refresh_cookie.lower()  # still a browser-session login
    sixth = AuthedClient(client).post("/api/v1/auth/change-password", json={"current_password": "NewPass123!", "new_password": "Another123!"})
    assert sixth.status_code == 429
    assert "auth.change_password_failed" in _actions(db_session)


# ---------------------------------------------------------------- session revocation ----

def test_logout_needs_csrf_and_kills_the_access_token_at_once(client, db_session):
    _make_student(db_session, code="DS-960030")
    assert _login(client, "DS-960030").status_code == 200
    access = client.cookies.get("access_token")

    assert client.post("/api/v1/auth/logout").status_code == 403  # no CSRF header
    assert AuthedClient(client).post("/api/v1/auth/logout").status_code == 204

    replay = TestClient(app).get("/api/v1/auth/me", headers={"cookie": f"access_token={access}"})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "SESSION_REVOKED"


def test_deactivating_a_student_ends_their_session(admin_client, db_session):
    student = _make_student(db_session, code="DS-960031")
    student_client = TestClient(app)
    assert _login(student_client, "DS-960031").status_code == 200
    assert student_client.get("/api/v1/auth/me").status_code == 200

    assert admin_client.patch(f"/api/v1/admin/students/{student.id}", json={"is_active": False}).status_code == 200
    assert student_client.get("/api/v1/auth/me").status_code == 401
    db_session.expire_all()
    assert db_session.get(User, student.id).is_active is False


# ------------------------------------------------------------------ origin + headers ----

def test_unsafe_requests_from_another_origin_are_refused(admin_client):
    evil = admin_client.post("/api/v1/admin/groups", json={"name": "Evil group", "track": "est", "stage": "basics"}, headers={"origin": "https://evil.example"})
    assert evil.status_code == 403
    assert evil.json()["error"]["code"] == "ORIGIN_NOT_ALLOWED"
    from app.core.config import settings

    ok = admin_client.post("/api/v1/admin/groups", json={"name": "Good group", "track": "est", "stage": "basics"}, headers={"origin": settings.frontend_url})
    assert ok.status_code == 201, ok.text


def test_api_security_headers(admin_client):
    response = admin_client.get("/api/v1/auth/me")
    assert response.headers["content-security-policy"].startswith("default-src 'none'")
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "camera=()" in response.headers["permissions-policy"]
