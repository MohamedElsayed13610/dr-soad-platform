"""PHASE-R R6 «ملف الجروب» (design v2 Main `group`): GET /admin/groups/{id}/file has the ranked members
(points, trend, average, attendance, lessons), the stage's exams (solved, mean, top, lowest), the last 12
sessions and the lesson averages, in a fixed number of queries; admins only."""

from datetime import timedelta

from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.courses import Course, CourseAccent, Lesson, Section
from app.models.exams import (
    AttemptStatus,
    ChoiceLabel,
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamChoice,
    ExamKind,
    ExamQuestion,
    QuestionType,
)
from app.models.groups import GroupMembership, GroupPoints, StudentGroup
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from tests.test_appearance import _student_client
from tests.test_query_counts import count_queries
from tests.test_students_folders_r6 import _student


def _setup(db):
    academy_id = get_default_academy_id(db)
    course = Course(academy_id=academy_id, title="GF course", title_search="gf course", accent=CourseAccent.blue, is_published=True)
    db.add(course)
    db.flush()
    group = StudentGroup(academy_id=academy_id, name="GF G", name_search="gf g", color_key=4, course_id=course.id)
    other_course = Course(academy_id=academy_id, title="Other", title_search="other", accent=CourseAccent.blue, is_published=True)
    db.add_all([group, other_course])
    db.flush()
    section = Section(course_id=course.id, title="S", position=1)
    db.add(section)
    db.flush()
    l1, l2 = Lesson(section_id=section.id, title="Linear", position=1), Lesson(section_id=section.id, title="Circles", position=2)
    db.add_all([l1, l2])
    a, b, c = _student(db, "TA-093001"), _student(db, "TA-093002"), _student(db, "TA-093003")
    a.full_name, b.full_name, c.full_name = "Amr Ali", "Bassant Omar", "Carma Adel"
    db.add_all([GroupMembership(group_id=group.id, user_id=u.id) for u in (a, b, c)])
    db.add_all([GroupPoints(group_id=group.id, user_id=a.id, points=600), GroupPoints(group_id=group.id, user_id=b.id, points=200)])
    db.flush()
    return academy_id, course, other_course, group, (l1, l2), (a, b, c)


def test_group_file_members_exams_sessions_and_lessons(admin_client, db_session, engine):
    academy_id, course, other_course, group, (l1, l2), (a, b, c) = _setup(db_session)
    now = utcnow()
    q1 = Exam(academy_id=academy_id, course_id=course.id, title="Quiz 1", is_published=True)
    q2 = Exam(academy_id=academy_id, course_id=course.id, title="Quiz 2", is_published=True)
    practice = Exam(academy_id=academy_id, course_id=course.id, title="P", kind=ExamKind.practice, is_published=True)
    elsewhere = Exam(academy_id=academy_id, course_id=other_course.id, title="Elsewhere", is_published=True)
    db_session.add_all([q1, q2, practice, elsewhere])
    db_session.flush()
    questions = []
    for i, lesson in enumerate((l1, l2)):
        q = ExamQuestion(exam_id=q2.id, question_type=QuestionType.text_mcq, position=i, lesson_id=lesson.id)
        db_session.add(q)
        db_session.flush()
        right = ExamChoice(question_id=q.id, label=ChoiceLabel.A, is_correct=True)
        db_session.add_all([right, ExamChoice(question_id=q.id, label=ChoiceLabel.B)])
        db_session.flush()
        questions.append((q, right))

    def attempt(user, exam, pct, ago, no=1):
        x = ExamAttempt(exam_id=exam.id, user_id=user.id, attempt_no=no, status=AttemptStatus.submitted, expires_at=now,
                        submitted_at=now - timedelta(days=ago), percentage=pct)
        db_session.add(x)
        db_session.flush()
        return x

    attempt(a, q1, 90, 5)
    attempt(b, q1, 40, 5)
    old = attempt(a, q2, 10, 3)
    new = attempt(a, q2, 70, 2, no=2)
    old.superseded_by_id = new.id
    attempt(b, q2, 30, 2)
    attempt(a, practice, 0, 1)
    attempt(c, elsewhere, 100, 1)
    db_session.add(ExamAnswer(attempt_id=new.id, question_id=questions[0][0].id, choice_id=questions[0][1].id))  # a: Linear right

    sessions = [LiveSession(academy_id=academy_id, course_id=course.id, group_id=group.id, title=f"S{i:02d}", join_url="https://meet.example/x",
                            starts_at=now - timedelta(days=20 - i), ends_at=now - timedelta(days=20 - i) + timedelta(hours=1)) for i in range(14)]
    db_session.add_all(sessions)
    db_session.flush()
    for i, s in enumerate(sessions):
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=a.id, status=AttendanceStatus.present))
        db_session.add(AttendanceRecord(live_session_id=s.id, user_id=b.id, status=AttendanceStatus.absent if i % 2 else AttendanceStatus.late))
    db_session.commit()

    with count_queries(engine) as first:
        body = admin_client.get(f"/api/v1/admin/groups/{group.id}/file").json()
    assert body["group"]["id"] == group.id and body["group"]["color_key"] == 4 and body["detail"]["name"] == "GF G"
    rows = {m["student_code"]: m for m in body["members"]}
    assert [m["student_code"] for m in body["members"]] == ["TA-093001", "TA-093002", "TA-093003"]  # by points
    assert {k: rows["TA-093001"][k] for k in ("rank", "points", "sticker", "average", "exams", "last_change", "attendance")} == {
        "rank": 1, "points": 600, "sticker": "شاطر", "average": 80, "exams": 2, "last_change": -20, "attendance": 100,
    }
    assert {k: rows["TA-093002"][k] for k in ("average", "last_change", "attendance")} == {"average": 35, "last_change": -10, "attendance": 50}
    assert (rows["TA-093003"]["average"], rows["TA-093003"]["attendance"], rows["TA-093003"]["sticker"]) == (None, None, None)
    assert rows["TA-093001"]["lessons"] == {str(l1.id): 100, str(l2.id): 0} and rows["TA-093002"]["lessons"] == {str(l1.id): 0, str(l2.id): 0}
    assert [(e["title"], e["solved"], e["mean"], e["top_name"], e["top"], e["low_name"], e["low"], e["below_half"]) for e in body["exams"]] == [
        ("Quiz 1", 2, 65, "Amr", 90, "Bassant", 40, 1), ("Quiz 2", 2, 50, "Amr", 70, "Bassant", 30, 1),
    ]
    assert [s["title"] for s in body["sessions"]] == [f"S{i:02d}" for i in range(2, 14)]  # the last 12, oldest first
    assert (body["sessions"][0]["attended"], body["sessions"][0]["marked"], body["sessions"][1]["attended"]) == (2, 2, 1)
    assert [(x["title"], x["average"]) for x in body["lessons"]] == [("Linear", 50), ("Circles", 0)]

    # More history, same number of queries.
    for i in range(5):
        extra = Exam(academy_id=academy_id, course_id=course.id, title=f"Extra {i}", is_published=True)
        db_session.add(extra)
        db_session.flush()
        attempt(c, extra, 60, 4)
    db_session.commit()
    with count_queries(engine) as second:
        assert len(admin_client.get(f"/api/v1/admin/groups/{group.id}/file").json()["exams"]) == 7
    assert len(second) == len(first), (len(first), len(second))


def test_group_file_empty_group_and_admin_only(admin_client, db_session):
    academy_id = get_default_academy_id(db_session)
    group = StudentGroup(academy_id=academy_id, name="GF empty", name_search="gf empty")
    db_session.add(group)
    db_session.commit()
    body = admin_client.get(f"/api/v1/admin/groups/{group.id}/file").json()
    assert (body["members"], body["exams"], body["sessions"], body["lessons"]) == ([], [], [], [])
    assert admin_client.get("/api/v1/admin/groups/999999/file").status_code == 404
    assert _student_client(db_session).get(f"/api/v1/admin/groups/{group.id}/file").status_code == 403
