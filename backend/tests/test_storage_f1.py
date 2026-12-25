"""Foundation 1.1 (2026-12-25): the deployed site returned 500 on every page that signs a file URL
(settings, image questions in the bank, mocks, the mock report, report PDFs) because file storage
was not configured there: boto3 raised "Invalid endpoint". Without storage, pages now load with no
image URLs; uploads, single-file links and new image exams say why they can't go on (503); the
admin home says storage isn't set up; the backup job records a clear reason."""

import pytest

from app.core.config import settings
from app.jobs import backup as backup_job
from app.models.bank import BankQuestion
from app.services import files as files_svc
from tests.images import FAKE_PNG
from tests.test_appearance import _authed
from tests.test_attempt_report_p3 import _take
from tests.test_exam_screen_p3 import _image
from tests.test_mocks_p4 import API, KEY, _create, _fill, _key, _setup, _tag
from tests.test_student_exams import _enroll, _make_student


def _storage_off(monkeypatch):
    for name in ("r2_endpoint_url", "r2_access_key_id", "r2_secret_access_key", "r2_public_endpoint_url"):
        monkeypatch.setattr(settings, name, "")


def _image_mock(admin_client, db_session):
    """A published 50-image mock saved to the bank, the reference sheet set, and one student who
    already took it once; returns (exam id, lesson id, student client, attempt id)."""
    adv, (eq, _, _) = _setup(db_session)
    exam_id = _create(admin_client, adv).json()["id"]
    _fill(admin_client, exam_id, 50)
    _key(admin_client, exam_id)
    _tag(admin_client, exam_id, (1, 50, eq.id))
    assert admin_client.post(f"{API}/{exam_id}/save-to-bank").status_code == 200
    assert admin_client.post(f"{API}/{exam_id}/publish").status_code == 200
    assert admin_client.put("/api/v1/admin/settings", json={"reference_sheet_file_id": _image(admin_client)}).status_code == 200
    for code in ("DS-091101", "DS-091102"):
        _enroll(db_session, _make_student(db_session, code), adv)
    taker = _authed("DS-091101", "Whatever123!")
    attempt_id = _take(taker, exam_id, {pos: KEY[pos - 1] for pos in range(1, 26)})
    return exam_id, eq.id, taker, attempt_id


def test_pages_load_without_storage(admin_client, db_session, fake_s3, monkeypatch):
    exam_id, lesson_id, taker, attempt_id = _image_mock(admin_client, db_session)
    assert db_session.query(BankQuestion).filter(BankQuestion.image_file_id.is_not(None)).count() == 50
    _storage_off(monkeypatch)
    assert not files_svc.storage_ready()

    r = admin_client.get("/api/v1/admin/settings")
    assert r.status_code == 200, r.text
    assert r.json()["reference_sheet_url"] is None

    for difficulty in ("", "&difficulty=medium"):
        r = admin_client.get(f"/api/v1/admin/bank/questions?lesson_id={lesson_id}{difficulty}")
        assert r.status_code == 200, r.text
        assert r.json()["items"] and all(q["image_url"] is None for q in r.json()["items"])

    r = admin_client.get(f"{API}/{exam_id}")
    assert r.status_code == 200, r.text
    assert len(r.json()["questions"]) == 50 and all(q["image_url"] is None for q in r.json()["questions"])

    for client, url in ((taker, f"/api/v1/me/attempts/{attempt_id}/report"), (admin_client, f"/api/v1/admin/attempts/{attempt_id}/report")):
        r = client.get(url)
        assert r.status_code == 200, r.text
        assert r.json()["correct"] == 25 and all(q["image_url"] is None for q in r.json()["questions"])

    student_id = taker.get("/api/v1/auth/me").json()["id"]
    for url in (f"/api/v1/admin/reports/students/{student_id}.pdf", f"/api/v1/admin/reports/parent-reports/{student_id}.pdf"):
        r = admin_client.get(url)
        assert r.status_code == 200, (url, r.text[:200])
        assert r.content.startswith(b"%PDF")


def test_what_needs_storage_says_so(admin_client, db_session, fake_s3, monkeypatch):
    exam_id, _, _, _ = _image_mock(admin_client, db_session)
    file_id = _image(admin_client)
    _storage_off(monkeypatch)

    # A new start on an image exam would run the clock on blank questions.
    fresh = _authed("DS-091102", "Whatever123!")
    r = fresh.post(f"/api/v1/me/exams/{exam_id}/start")
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "STORAGE_NOT_CONFIGURED"
    assert "صور" in r.json()["error"]["message"]
    assert fresh.get(f"/api/v1/me/exams/{exam_id}").status_code == 200  # the pre-start page still loads

    r = admin_client.post("/api/v1/admin/files", files={"file": ("q.png", FAKE_PNG, "image/png")}, data={"purpose": "question_image"})
    assert (r.status_code, r.json()["error"]["code"]) == (503, "STORAGE_NOT_CONFIGURED")
    r = admin_client.get(f"/api/v1/admin/files/{file_id}/url")
    assert (r.status_code, r.json()["error"]["code"]) == (503, "STORAGE_NOT_CONFIGURED")

    needs = {n["code"]: n for n in admin_client.get("/api/v1/admin/dashboard").json()["needs"]}
    assert needs["storage_not_configured"]["tone"] == "danger"


def test_storage_ready_needs_endpoint_and_keys(monkeypatch):
    _storage_off(monkeypatch)
    assert not files_svc.storage_ready()
    assert files_svc.signed_urls(None, ["any-id"]) == {}  # no query, no error
    assert files_svc.signed_url(None, "any-id") is None
    monkeypatch.setattr(settings, "r2_endpoint_url", "http://minio:9000")
    assert not files_svc.storage_ready()  # keys still missing
    monkeypatch.setattr(settings, "r2_access_key_id", "k")
    monkeypatch.setattr(settings, "r2_secret_access_key", "s")
    assert files_svc.storage_ready()


def test_admin_home_has_no_storage_warning_when_configured(admin_client, fake_s3):
    codes = {n["code"] for n in admin_client.get("/api/v1/admin/dashboard").json()["needs"]}
    assert "storage_not_configured" not in codes


def test_backup_says_storage_is_not_configured(monkeypatch):
    _storage_off(monkeypatch)
    for name in ("backup_r2_endpoint_url", "backup_r2_access_key_id", "backup_r2_secret_access_key"):
        monkeypatch.setattr(settings, name, "")
    with pytest.raises(RuntimeError, match="not configured"):
        backup_job.run()


def test_backup_keeps_the_first_error_when_cleanup_fails_too(fake_s3, monkeypatch):
    """A missing backup bucket made the cleanup fail as well (NoSuchBucket on ListObjectsV2), and
    job_runs recorded that second error instead of the first."""
    def upload_fails(*a, **kw):
        raise RuntimeError("upload failed: bucket missing")

    def cleanup_fails(*a, **kw):
        raise RuntimeError("cleanup failed too")

    monkeypatch.setattr(backup_job, "_dump_database", lambda: b"db")
    monkeypatch.setattr(backup_job.storage_r2, "upload_bytes", upload_fails)
    monkeypatch.setattr(backup_job, "_delete_batch", cleanup_fails)
    with pytest.raises(RuntimeError, match="upload failed"):
        backup_job.run()
