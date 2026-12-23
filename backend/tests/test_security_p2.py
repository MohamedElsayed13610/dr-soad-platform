"""P-SEC part 2 (docs/dr-soad/SECURITY.md): authorization fixes and an IDOR sweep over every route."""

import hashlib
import re
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.time import utcnow
from app.main import app
from app.models.audit import AuditLog
from app.models.exams import AttemptStatus, ExamAttempt
from app.services import video
from tests.conftest import AuthedClient
from tests.test_courses import FAKE_PDF, FAKE_PNG, _login_student, _make_course, _make_student
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _publish
from tests.helpers import enroll

BUNNY_VIDEO = "0b3e8c4a-1f2d-4c5e-9a7b-112233445566"


def _lesson(admin_client, course_id, **lesson_fields):
    section = admin_client.post(f"/api/v1/admin/courses/{course_id}/sections", json={"title": "S1"}).json()["sections"][0]
    created = admin_client.post(f"/api/v1/admin/sections/{section['id']}/lessons", json={"title": "L1", **lesson_fields})
    assert created.status_code == 201, created.text
    return created.json()["sections"][0]["lessons"][0]


def _enrolled_student(db_session, client, course, code):
    student = _make_student(db_session, code=code)
    enroll(db_session, student.id, course.id)
    db_session.commit()
    return student, _login_student(client, code)


# ------------------------------------------------------------------------------ A1 logo ----

def test_public_logo_route_signs_only_the_current_logo(admin_client, client, fake_s3):
    material = admin_client.post("/api/v1/admin/files", files={"file": ("n.pdf", FAKE_PDF, "application/pdf")}, data={"purpose": "material_pdf"}).json()
    assert client.get(f"/api/v1/public/logo/{material['id']}", follow_redirects=False).status_code == 404

    logo = admin_client.post("/api/v1/admin/files", files={"file": ("logo.png", FAKE_PNG, "image/png")}, data={"purpose": "logo"})
    assert logo.status_code == 201, logo.text
    assert admin_client.put("/api/v1/admin/settings/appearance", json={"theme_key": "plum_rose", "logo_file_id": logo.json()["id"]}).status_code == 200
    ok = client.get(f"/api/v1/public/logo/{logo.json()['id']}", follow_redirects=False)
    assert ok.status_code in (302, 307)
    assert ok.headers["cache-control"] == "public, max-age=300"
    assert client.get(f"/api/v1/public/logo/{material['id']}", follow_redirects=False).status_code == 404


# ------------------------------------------------------------------- A3 attempt payload ----

def test_attempt_shows_questions_only_while_running(admin_client, client, db_session):
    course = _make_course(db_session, title="SAT Math — A3")
    exam = _create_exam_via_api(admin_client, course.id, max_attempts=2)
    _add_text_question(admin_client, exam["id"])
    _publish(admin_client, exam["id"])
    student, authed = _enrolled_student(db_session, client, course, "DS-970001")

    # A granted attempt whose clock hasn't started: no questions.
    granted = ExamAttempt(exam_id=exam["id"], user_id=student.id, attempt_no=1, status=AttemptStatus.granted, expires_at=utcnow() + timedelta(hours=1))
    db_session.add(granted)
    db_session.commit()
    before = authed.get(f"/api/v1/me/attempts/{granted.id}").json()
    assert before["status"] == "granted" and before["questions"] == []

    started = authed.post(f"/api/v1/me/exams/{exam['id']}/start")
    assert started.status_code in (200, 201), started.text
    attempt_id = started.json()["attempt_id"]
    assert len(authed.get(f"/api/v1/me/attempts/{attempt_id}").json()["questions"]) == 1

    assert authed.post(f"/api/v1/me/attempts/{attempt_id}/submit", json={"client_seq": 1, "answers": []}).status_code == 200
    after = authed.get(f"/api/v1/me/attempts/{attempt_id}").json()
    assert after["status"] == "submitted" and after["questions"] == [] and after["saved_answers"] == {}


# ----------------------------------------------------------------------- B4 video + files ----

def test_video_playback_never_returns_the_stored_url(monkeypatch):
    monkeypatch.setattr(settings, "bunny_stream_token_key", "test-key")
    monkeypatch.setattr(settings, "video_token_ttl_seconds", 600)
    bunny = video.playback(f"https://iframe.mediadelivery.net/embed/4242/{BUNNY_VIDEO}", open_url="/x", now=1_000_000)
    expected_token = hashlib.sha256(f"test-key{BUNNY_VIDEO}1000600".encode()).hexdigest()
    assert bunny.kind == "bunny"
    assert bunny.embed_url == f"https://iframe.mediadelivery.net/embed/4242/{BUNNY_VIDEO}?token={expected_token}&expires=1000600"
    assert bunny.expires_at is not None and bunny.open_url is None

    monkeypatch.setattr(settings, "bunny_stream_token_key", "")
    unsigned = video.playback(f"https://video.bunnycdn.com/play/4242/{BUNNY_VIDEO}", open_url="/x")
    assert unsigned.embed_url == f"https://iframe.mediadelivery.net/embed/4242/{BUNNY_VIDEO}" and unsigned.expires_at is None

    cf = video.playback("https://customer-abc123.cloudflarestream.com/" + "a" * 32 + "/watch", open_url="/x")
    assert cf.kind == "cfstream" and cf.embed_url == "https://iframe.videodelivery.net/" + "a" * 32

    zoom = video.playback("https://us02web.zoom.us/rec/share/SECRET?pwd=abc", open_url="/api/v1/me/lessons/5/recording")
    assert zoom.kind == "zoom" and zoom.embed_url is None and zoom.open_url == "/api/v1/me/lessons/5/recording"
    assert "SECRET" not in zoom.model_dump_json()


def test_unembeddable_recording_goes_through_an_access_checked_redirect(admin_client, client, db_session):
    course = _make_course(db_session, title="EST Math — B4")
    lesson = _lesson(admin_client, course.id, recording_url="https://us02web.zoom.us/rec/share/SECRET?pwd=abc")
    _, authed = _enrolled_student(db_session, client, course, "DS-970010")

    detail = authed.get(f"/api/v1/me/lessons/{lesson['id']}")
    assert detail.status_code == 200
    assert "SECRET" not in detail.text
    open_url = detail.json()["recording"]["open_url"]
    assert open_url == f"/api/v1/me/lessons/{lesson['id']}/recording"

    redirect = authed.get(open_url, follow_redirects=False)
    assert redirect.status_code == 302 and "SECRET" in redirect.headers["location"]
    db_session.expire_all()
    assert db_session.scalar(select(AuditLog).where(AuditLog.action == "lesson.recording_open")) is not None

    _make_student(db_session, code="DS-970011")
    outsider = _login_student(client, "DS-970011")
    assert outsider.get(open_url, follow_redirects=False).status_code == 404


def test_view_only_materials_open_inline_and_unpublished_lessons_are_hidden(admin_client, client, db_session, fake_s3):
    course = _make_course(db_session, title="SAT Math — files")
    lesson = _lesson(admin_client, course.id)
    file_id = admin_client.post("/api/v1/admin/files", files={"file": ("n.pdf", FAKE_PDF, "application/pdf")}, data={"purpose": "material_pdf"}).json()["id"]
    for title, downloadable in (("View only", False), ("Download", True)):
        response = admin_client.post(f"/api/v1/admin/lessons/{lesson['id']}/materials", json={"title": title, "material_type": "file", "file_id": file_id, "is_downloadable": downloadable})
        assert response.status_code == 201, response.text
    _, authed = _enrolled_student(db_session, client, course, "DS-970020")

    urls = {m["title"]: m["url"] for m in authed.get(f"/api/v1/me/lessons/{lesson['id']}").json()["materials"]}
    assert urls["View only"].endswith("disposition=inline")
    assert urls["Download"].endswith("disposition=attachment")

    course.is_published = False
    db_session.commit()
    assert authed.post(f"/api/v1/me/lessons/{lesson['id']}/watch", json={"position_s": 5}).status_code == 404


# --------------------------------------------------------------------------- B5 URLs ----

@pytest.mark.parametrize("bad", ["javascript:alert(1)", "data:text/html,hi", "ftp://x.example/a", "https://"])
def test_only_http_links_are_stored(admin_client, db_session, bad):
    course = _make_course(db_session, title=f"Course {bad[:8]}")
    section = admin_client.post(f"/api/v1/admin/courses/{course.id}/sections", json={"title": "S1"}).json()["sections"][0]
    lesson = admin_client.post(f"/api/v1/admin/sections/{section['id']}/lessons", json={"title": "L1", "recording_url": bad})
    assert lesson.status_code == 422
    assert admin_client.put("/api/v1/admin/settings", json={"whatsapp_url": bad}).status_code == 422
    live = admin_client.post("/api/v1/admin/live-sessions", json={
        "title": "Live", "course_id": course.id, "join_url": bad,
        "starts_at": "2030-01-01T10:00:00Z", "ends_at": "2030-01-01T11:00:00Z",
    })
    assert live.status_code == 422


def test_clearing_a_link_with_an_empty_string_still_works(admin_client):
    assert admin_client.put("/api/v1/admin/settings", json={"whatsapp_url": ""}).status_code == 200


# --------------------------------------------------------------------- B7 file + bulk ----

def test_files_must_fit_their_use_and_bulk_targets_must_exist(admin_client, db_session, fake_s3):
    image = admin_client.post("/api/v1/admin/files", files={"file": ("q.png", FAKE_PNG, "image/png")}, data={"purpose": "question_image"}).json()
    created = admin_client.post("/api/v1/admin/courses", json={"title": "Cover test", "cover_file_id": image["id"]})
    assert created.status_code == 422 and created.json()["error"]["code"] == "FILE_INVALID"

    course = _make_course(db_session, title="Material test")
    lesson = _lesson(admin_client, course.id)
    wrong = admin_client.post(f"/api/v1/admin/lessons/{lesson['id']}/materials", json={"title": "x", "material_type": "file", "file_id": image["id"]})
    assert wrong.status_code == 422

    student = _make_student(db_session, code="DS-970030")
    bulk = admin_client.post("/api/v1/admin/students/bulk", json={"student_ids": [student.id], "action": "add_to_group", "group_id": 999999})
    assert bulk.status_code == 404 and bulk.json()["error"]["code"] == "GROUP_NOT_FOUND"


# ------------------------------------------------------------------------ B10 assistants ----

def test_assistants_cannot_read_admin_accounts_or_the_audit_log(admin_client, client):
    created = admin_client.post("/api/v1/admin/admins", json={"full_name": "Assistant", "email": "assistant@drsoad.dev", "password": "AssistantPass123!"})
    assert created.status_code == 201, created.text
    assert client.post("/api/v1/auth/login", json={"identifier": "assistant@drsoad.dev", "password": "AssistantPass123!"}).status_code == 200
    assistant = AuthedClient(client)
    assert assistant.get("/api/v1/admin/admins").status_code == 403
    assert assistant.get("/api/v1/admin/audit-log").status_code == 403
    assert assistant.get("/api/v1/admin/settings").status_code == 200


# --------------------------------------------------------------------- IDOR route sweep ----

PUBLIC_ROUTES = {
    ("GET", "/api/v1/public/branding"), ("GET", "/api/v1/public/logo/{file_id}"),
    ("POST", "/api/v1/auth/login"), ("POST", "/api/v1/auth/refresh"), ("POST", "/api/v1/auth/logout"),
    # Phase R4: the parent portal's own login (child's code + phone), refresh and logout.
    ("POST", "/api/v1/parent/auth/login"), ("POST", "/api/v1/parent/auth/refresh"), ("POST", "/api/v1/parent/auth/logout"),
    ("GET", "/api/v1/health"),
}


def _api_routes():
    # FastAPI 0.168 nests included routers (_IncludedRouter), so walk the OpenAPI schema instead
    # of app.routes: it lists every API route and method.
    for path, operations in app.openapi()["paths"].items():
        if path.startswith(settings.api_prefix):
            for method in operations:
                if method.upper() not in ("HEAD", "OPTIONS"):
                    yield method.upper(), path


def _concrete(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "1", path)


def test_every_route_but_the_public_ones_needs_a_login(client):
    routes = list(_api_routes())
    assert len(routes) > 60
    leaks = []
    for method, path in routes:
        if (method, path) in PUBLIC_ROUTES:
            continue
        response = client.request(method, _concrete(path), json={})
        if response.status_code not in (401, 403):
            leaks.append((method, path, response.status_code))
    assert leaks == []


def test_students_get_403_on_every_admin_route(client, db_session):
    _make_student(db_session, code="DS-970040")
    student = _login_student(client, "DS-970040")
    leaks = []
    from app.core.rate_limit import rate_limiter

    for method, path in _api_routes():
        if not path.startswith(f"{settings.api_prefix}/admin"):
            continue
        # The limiter runs before the role check; one student walking every export route would hit
        # the export budget (10/min) and get 429, which would hide whether the route itself refuses.
        rate_limiter.clear()
        response = student.request(method, _concrete(path), json={})
        if response.status_code != 403:
            leaks.append((method, path, response.status_code))
    assert leaks == []


def test_students_cannot_reach_each_others_attempts(admin_client, client, db_session):
    course = _make_course(db_session, title="SAT Math — IDOR")
    exam = _create_exam_via_api(admin_client, course.id)
    _add_text_question(admin_client, exam["id"])
    _publish(admin_client, exam["id"])
    _, owner = _enrolled_student(db_session, client, course, "DS-970050")
    attempt_id = owner.post(f"/api/v1/me/exams/{exam['id']}/start").json()["attempt_id"]

    _, other = _enrolled_student(db_session, client, course, "DS-970051")
    assert other.get(f"/api/v1/me/attempts/{attempt_id}").status_code == 404
    assert other.put(f"/api/v1/me/attempts/{attempt_id}/answers", json={"client_seq": 1, "answers": []}).status_code == 404
    assert other.post(f"/api/v1/me/attempts/{attempt_id}/events", json={"type": "page_hidden"}).status_code == 404
    assert other.post(f"/api/v1/me/attempts/{attempt_id}/submit", json={"client_seq": 1, "answers": []}).status_code == 404
