"""PHASE-R R6 «افتحي الامتحان للطالب ده تاني»: once an exam's window closed, GET /admin/exams/{id}/late
lists who it was for and never tried it; POST /admin/exams/{id}/reopen gives one of them a granted try
(audited) that starts with the normal timer. Students who tried, or never had the exam, are refused."""

from datetime import timedelta

from sqlalchemy import select

from app.core.time import utcnow
from app.models.audit import AuditLog
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from tests.helpers import enroll
from tests.test_admin_attempts import (
    _add_text_question,
    _create_exam_via_api,
    _login_student,
    _make_course,
    _make_student,
    _publish,
)


def test_late_students_then_reopen_for_one(admin_client, db_session):
    course = _make_course(db_session, "Reopen course")
    exam = _create_exam_via_api(admin_client, course.id, title="Reopen quiz", duration_minutes=20)
    _add_text_question(admin_client, exam["id"])
    _publish(admin_client, exam["id"])
    late, done, stranger = _make_student(db_session, "TA-094001"), _make_student(db_session, "TA-094002"), _make_student(db_session, "TA-094003")
    enroll(db_session, late.id, course.id)
    enroll(db_session, done.id, course.id)
    now = utcnow()
    db_session.add(ExamAttempt(exam_id=exam["id"], user_id=done.id, attempt_no=1, status=AttemptStatus.submitted, expires_at=now, submitted_at=now, percentage=60))
    db_session.commit()

    assert admin_client.get(f"/api/v1/admin/exams/{exam['id']}/late").json() == {"window_closed": False, "items": []}

    row = db_session.get(Exam, exam["id"])
    row.starts_at, row.ends_at = now - timedelta(days=3), now - timedelta(days=1)
    db_session.commit()
    body = admin_client.get(f"/api/v1/admin/exams/{exam['id']}/late").json()
    assert body["window_closed"] is True
    assert [(x["student_id"], x["student_code"], x["group_name"]) for x in body["items"]] == [(late.id, "TA-094001", f"auto-{late.id}")]

    for who in (done, stranger):
        refused = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/reopen", json={"student_id": who.id})
        assert refused.status_code == 409 and refused.json()["error"]["code"] == "STUDENT_NOT_LATE", refused.text

    opened = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/reopen", json={"student_id": late.id, "extra_minutes": 10})
    assert opened.status_code == 201, opened.text
    assert opened.json()["status"] == "granted"
    assert admin_client.get(f"/api/v1/admin/exams/{exam['id']}/late").json()["items"] == []
    again = admin_client.post(f"/api/v1/admin/exams/{exam['id']}/reopen", json={"student_id": late.id})
    assert again.status_code == 409
    audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "exam.attempt.reopen").order_by(AuditLog.id.desc()))
    assert audit is not None and audit.summary["student_id"] == late.id and audit.summary["exam_id"] == exam["id"]

    # The student sees it in «الحالية», not started, and can start after the window closed.
    student = _login_student("TA-094001")
    card = next(c for c in student.get("/api/v1/me/exams").json() if c["id"] == exam["id"])
    assert (card["status"], card["open_attempt_status"]) == ("in_progress", "granted")
    started = student.post(f"/api/v1/me/exams/{exam['id']}/start")
    assert started.status_code == 200, started.text
    attempt = db_session.scalar(select(ExamAttempt).where(ExamAttempt.exam_id == exam["id"], ExamAttempt.user_id == late.id))
    db_session.refresh(attempt)
    assert attempt.status == AttemptStatus.in_progress
    minutes = (attempt.expires_at - attempt.started_at).total_seconds() / 60
    assert 29 <= minutes <= 31, minutes  # 20 + 10 extra


def test_late_and_reopen_are_admin_only(admin_client, db_session):
    course = _make_course(db_session, "Reopen admin only")
    exam = _create_exam_via_api(admin_client, course.id, title="Admin only quiz")
    student = _make_student(db_session, "TA-094010")
    enroll(db_session, student.id, course.id)
    db_session.commit()
    client = _login_student("TA-094010")
    assert client.get(f"/api/v1/admin/exams/{exam['id']}/late").status_code == 403
    assert client.post(f"/api/v1/admin/exams/{exam['id']}/reopen", json={"student_id": student.id}).status_code == 403
    assert admin_client.get("/api/v1/admin/exams/999999/late").status_code == 404
