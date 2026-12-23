"""QUESTIONS 12 (the owner's answer, 2026-12-23): a student in Advanced keeps her Basics quizzes as
practice. They stay listed and can be taken, but earn no points, and the home's next-exam card
does not offer them."""

from __future__ import annotations

from sqlalchemy import select

from app.models.groups import GroupPoints, PointEvent
from tests.test_attempt_report_p3 import _take
from tests.test_lesson_watch_r2 import _stage_student
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _publish


def _quiz(admin_client, course_id, title):
    exam = _create_exam_via_api(admin_client, course_id, title=title, max_attempts=3)
    _add_text_question(admin_client, exam["id"], correct="A")
    _add_text_question(admin_client, exam["id"], correct="A")
    _publish(admin_client, exam["id"])
    return exam


def _points(db, student) -> tuple[list[tuple[int | None, int]], int]:
    db.expire_all()
    events = db.scalars(select(PointEvent).where(PointEvent.user_id == student.id)).all()
    total = sum(db.scalars(select(GroupPoints.points).where(GroupPoints.user_id == student.id)).all())
    return [(e.ref_id, e.points) for e in events], total


def test_an_advanced_students_basics_quiz_is_practice_with_no_points(admin_client, db_session):
    student, advanced, basics, me = _stage_student(admin_client, db_session, "DS-Q12001", stage="advanced")
    assert basics != advanced  # the group keeps its track's Basics as review
    review_quiz = _quiz(admin_client, basics, "Basics quiz")
    own_quiz = _quiz(admin_client, advanced, "Advanced mock-up quiz")

    cards = {c["id"]: c for c in me.get("/api/v1/me/exams").json()}
    assert cards[review_quiz["id"]]["review"] is True  # still listed, as practice
    assert cards[own_quiz["id"]]["review"] is False
    assert me.get(f"/api/v1/me/exams/{review_quiz['id']}").json()["review"] is True

    # The home offers her own stage's quiz, never the review one.
    assert me.get("/api/v1/me/dashboard").json()["next_exam"]["id"] == own_quiz["id"]

    _take(me, review_quiz["id"], {1: "A", 2: "A"})  # 100 %: practice, nothing paid
    assert _points(db_session, student) == ([], 0)
    _take(me, own_quiz["id"], {1: "A", 2: "A"})
    events, total = _points(db_session, student)
    assert [ref for ref, _ in events] == [own_quiz["id"]] and total > 0


def test_a_basics_student_still_earns_points_for_her_basics_quiz(admin_client, db_session):
    student, basics, _, me = _stage_student(admin_client, db_session, "DS-Q12002", stage="basics")
    quiz = _quiz(admin_client, basics, "Basics quiz")
    assert me.get("/api/v1/me/exams").json()[0]["review"] is False
    _take(me, quiz["id"], {1: "A", 2: "A"})
    events, total = _points(db_session, student)
    assert [ref for ref, _ in events] == [quiz["id"]] and total > 0
