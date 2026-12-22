"""P5 part 3: «كويز الدرس» on the lesson page (design Student-Lessons)."""
from datetime import timedelta

from sqlalchemy import update

from app.core.time import utcnow
from app.models.courses import Lesson, Section
from app.models.exams import Exam, ExamKind, ExamQuestion
from app.models.groups import Enrollment
from tests.test_live_sessions import _login_student, _make_course, _make_student
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _publish


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def _quiz(admin_client, db, course, lesson, *, title, kind=ExamKind.basic, starts_in=None):
    extra = {"starts_at": _iso(utcnow() + timedelta(days=starts_in))} if starts_in is not None else {}
    exam = _create_exam_via_api(admin_client, course.id, title=title, **extra)
    _add_text_question(admin_client, exam["id"])
    _publish(admin_client, exam["id"])
    db.execute(update(ExamQuestion).where(ExamQuestion.exam_id == exam["id"]).values(lesson_id=lesson.id))
    db.execute(update(Exam).where(Exam.id == exam["id"]).values(kind=kind))
    db.commit()
    return exam["id"]


def test_lesson_quiz_is_the_newest_open_basic_quiz_on_that_lesson(admin_client, client, db_session):
    course = _make_course(db_session, title="EST Basics")
    section = Section(course_id=course.id, title="Equations", position=1)
    db_session.add(section)
    db_session.flush()
    l1, l2, l3 = (Lesson(section_id=section.id, title=t, position=i) for i, t in enumerate(["Linear", "Isolations", "Keywords"]))
    db_session.add_all([l1, l2, l3])
    student = _make_student(db_session, "TA-072001")
    db_session.add(Enrollment(user_id=student.id, course_id=course.id))
    db_session.commit()

    older = _quiz(admin_client, db_session, course, l1, title="Quiz 1")
    newer = _quiz(admin_client, db_session, course, l1, title="Quiz 2")
    _quiz(admin_client, db_session, course, l2, title="Mock", kind=ExamKind.mock)
    _quiz(admin_client, db_session, course, l3, title="Next week", starts_in=7)

    me = _login_student(client, "TA-072001")
    detail = lambda lesson: me.get(f"/api/v1/me/lessons/{lesson.id}").json()  # noqa: E731
    assert detail(l1)["quiz_exam_id"] == newer != older
    assert detail(l2)["quiz_exam_id"] is None  # a mock is not a lesson quiz
    assert detail(l3)["quiz_exam_id"] is None  # not open yet
