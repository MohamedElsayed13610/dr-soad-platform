"""P5 part 3 had «كويز الدرس» on the lesson page; SPEC §16 D7 (R2) removed it: exams live only in «الامتحانات»."""
from datetime import timedelta

from sqlalchemy import update

from app.core.time import utcnow
from app.models.courses import Lesson, Section
from app.models.exams import Exam, ExamKind, ExamQuestion
from tests.test_live_sessions import _login_student, _make_course, _make_student
from tests.test_student_exams import _add_text_question, _create_exam_via_api, _publish
from tests.helpers import enroll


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


def test_the_lesson_page_has_no_quiz_button(admin_client, client, db_session):
    course = _make_course(db_session, title="EST Basics")
    section = Section(course_id=course.id, title="Equations", position=1)
    db_session.add(section)
    db_session.flush()
    lesson = Lesson(section_id=section.id, title="Linear", position=0)
    db_session.add(lesson)
    student = _make_student(db_session, "TA-072001")
    enroll(db_session, student.id, course.id)
    db_session.commit()
    _quiz(admin_client, db_session, course, lesson, title="Quiz 1")

    me = _login_student(client, "TA-072001")
    body = me.get(f"/api/v1/me/lessons/{lesson.id}").json()
    assert "quiz_exam_id" not in body
