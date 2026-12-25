"""PHASE-R R6 students folders: each row of GET /admin/students carries the folder's facts (group,
colour, points, top sticker, average), the search finds a phone number, and «من غير جروب» filters."""

from app.core.search import normalize_search_text
from app.core.security import hash_password
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.courses import Course, CourseAccent
from app.models.exams import AttemptStatus, Exam, ExamAttempt, ExamKind
from app.models.groups import GroupMembership, GroupPoints, StudentGroup
from app.models.identity import StudentProfile, User, UserRole


def _student(db, code, *, phone=""):
    academy_id = get_default_academy_id(db)
    user = User(academy_id=academy_id, role=UserRole.student, full_name=f"Folder {code}", full_name_search=normalize_search_text(f"Folder {code}"),
                student_code=code, password_hash=hash_password("Whatever123!"))
    db.add(user)
    db.flush()
    db.add(StudentProfile(user_id=user.id, phone=phone))
    return user


def test_student_rows_carry_the_folder_facts(admin_client, db_session):
    academy_id = get_default_academy_id(db_session)
    course = Course(academy_id=academy_id, title="Folder course", title_search="folder course", accent=CourseAccent.blue, is_published=True)
    group = StudentGroup(academy_id=academy_id, name="Folder G", name_search="folder g", color_key=5)
    db_session.add_all([course, group])
    db_session.flush()
    star = _student(db_session, "TA-092001", phone="0100 123 4567")
    loner = _student(db_session, "TA-092002")
    db_session.add(GroupMembership(group_id=group.id, user_id=star.id))
    db_session.add(GroupPoints(group_id=group.id, user_id=star.id, points=600))
    quiz = Exam(academy_id=academy_id, course_id=course.id, title="Q", is_published=True)
    practice = Exam(academy_id=academy_id, course_id=course.id, title="P", kind=ExamKind.practice, is_published=True)
    db_session.add_all([quiz, practice])
    db_session.flush()
    now = utcnow()
    old = ExamAttempt(exam_id=quiz.id, user_id=star.id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now, percentage=10)
    db_session.add(old)
    db_session.flush()
    new = ExamAttempt(exam_id=quiz.id, user_id=star.id, attempt_no=2, status=AttemptStatus.submitted, expires_at=now, submitted_at=now, percentage=80)
    db_session.add(new)
    db_session.flush()
    old.superseded_by_id = new.id  # reopened: only the new attempt counts
    db_session.add(ExamAttempt(exam_id=practice.id, user_id=star.id, status=AttemptStatus.submitted, expires_at=now, submitted_at=now, percentage=0))
    db_session.commit()

    rows = {r["student_code"]: r for r in admin_client.get("/api/v1/admin/students", params={"page_size": 100}).json()["items"]}
    assert {k: rows["TA-092001"][k] for k in ("group_id", "group_name", "group_color", "points", "sticker", "average_percent")} == {
        "group_id": group.id, "group_name": "Folder G", "group_color": 5, "points": 600, "sticker": "شاطر", "average_percent": 80,
    }
    assert {k: rows["TA-092002"][k] for k in ("group_name", "points", "sticker", "average_percent")} == {
        "group_name": None, "points": None, "sticker": None, "average_percent": None,
    }

    found = admin_client.get("/api/v1/admin/students", params={"q": "1234567"}).json()["items"]
    assert [r["student_code"] for r in found] == ["TA-092001"]
    alone = admin_client.get("/api/v1/admin/students", params={"no_group": True, "page_size": 100}).json()["items"]
    assert "TA-092002" in [r["student_code"] for r in alone] and "TA-092001" not in [r["student_code"] for r in alone]
    assert loner.id


def test_quick_add_checks_each_row_then_adds_the_good_ones_into_the_group(admin_client, db_session):
    """«إضافة طلبة» (design v2 Main `paste`): a name, an Egyptian mobile, not a number a student
    already has (here or higher up the list); dry_run only checks; the good rows go into the group."""
    academy_id = get_default_academy_id(db_session)
    group = StudentGroup(academy_id=academy_id, name="Quick G", name_search="quick g", color_key=2)
    db_session.add(group)
    _student(db_session, "TA-092101", phone="0100 000 0008")
    db_session.commit()
    students = [
        {"full_name": "ملك إيهاب", "phone": "0100 000 0021"},
        {"full_name": "يحيى سامح", "phone": "+20 100 000 0022", "address": "المعادي"},
        {"full_name": "مريم عادل", "phone": "01000000008"},      # a student has it
        {"full_name": "جنى حسام", "phone": ""},
        {"full_name": "عمر", "phone": "0100 12"},
        {"full_name": "", "phone": "01000000023"},
        {"full_name": "ملك تانية", "phone": "٠١٠٠٠٠٠٠٠٢١"},     # the first row's number, in Arabic digits
    ]
    dry = admin_client.post("/api/v1/admin/students/quick", json={"group_id": group.id, "students": students, "dry_run": True})
    assert dry.status_code == 200, dry.text
    assert [(r["status"], r["message"], r["phone"]) for r in dry.json()["rows"]] == [
        ("ready", "جاهز", "0100 000 0021"),
        ("ready", "جاهز", "0100 000 0022"),
        ("phone_taken", "الرقم ده متسجل قبل كده", "0100 000 0008"),
        ("phone_missing", "الموبايل ناقص", ""),
        ("phone_invalid", "رقم الموبايل مش كامل", "0100 12"),
        ("name", "اكتبي الاسم", "01000000023"),
        ("phone_taken", "الرقم ده متسجل قبل كده", "0100 000 0021"),
    ]
    assert db_session.query(User).filter(User.full_name == "ملك إيهاب").count() == 0

    resp = admin_client.post("/api/v1/admin/students/quick", json={"group_id": group.id, "students": students})
    assert resp.status_code == 200, resp.text
    saved = resp.json()["rows"]
    created = [r for r in saved if r["status"] == "created"]
    assert [r["full_name"] for r in created] == ["ملك إيهاب", "يحيى سامح"]
    assert all(r["student_code"] and r["generated_password"] for r in created)
    folders = {r["full_name"]: r for r in admin_client.get("/api/v1/admin/students", params={"group_id": group.id}).json()["items"]}
    assert set(folders) == {"ملك إيهاب", "يحيى سامح"}
    assert folders["يحيى سامح"]["phone"] == "0100 000 0022" and folders["يحيى سامح"]["address"] == "المعادي"
    again = admin_client.post("/api/v1/admin/students/quick", json={"group_id": group.id, "students": students[:1], "dry_run": True}).json()["rows"]
    assert again[0]["status"] == "phone_taken"
    assert admin_client.post("/api/v1/admin/students/quick", json={"group_id": 999999, "students": students[:1]}).status_code == 404
    # The code and the shown password log in (last: this swaps the client's cookies to the student).
    login = admin_client.post("/api/v1/auth/login", json={"identifier": created[0]["student_code"], "password": created[0]["generated_password"]})
    assert login.status_code == 200, login.text


def test_quick_add_is_admin_only(client, db_session):
    _student(db_session, "TA-092201")
    db_session.commit()
    assert client.post("/api/v1/auth/login", json={"identifier": "TA-092201", "password": "Whatever123!"}).status_code == 200
    assert client.post("/api/v1/admin/students/quick", json={"students": [{"full_name": "x y", "phone": "01000000099"}]}).status_code == 403


def test_student_file_blocks_score_answers_lessons_days_and_stickers(admin_client, db_session, engine):
    """The student file (design v2 Main `student`): her line against the group's, the answer split,
    the level per lesson, 56 days of practice, stickers; a re-opened exam counts its newest try."""
    from datetime import timedelta

    from app.models.courses import Lesson, Section
    from app.models.exams import ChoiceLabel, ExamAnswer, ExamChoice, ExamQuestion, QuestionType
    from app.models.mistakes import StudentMistake  # noqa: F401  (counted, none here)

    academy_id = get_default_academy_id(db_session)
    course = Course(academy_id=academy_id, title="File course", title_search="file course", accent=CourseAccent.blue, is_published=True)
    group = StudentGroup(academy_id=academy_id, name="File G", name_search="file g", color_key=3)
    db_session.add_all([course, group])
    db_session.flush()
    group.course_id = course.id  # her group's stage: its average counts this course's exams (rule 1.3.11)
    section = Section(course_id=course.id, title="S")
    db_session.add(section)
    db_session.flush()
    lesson = Lesson(section_id=section.id, title="Linear")
    db_session.add(lesson)
    me, mate = _student(db_session, "TA-092301"), _student(db_session, "TA-092302")
    db_session.add_all([GroupMembership(group_id=group.id, user_id=u.id) for u in (me, mate)])
    db_session.add(GroupPoints(group_id=group.id, user_id=me.id, points=600))
    quiz1 = Exam(academy_id=academy_id, course_id=course.id, title="Quiz 1", is_published=True)
    quiz2 = Exam(academy_id=academy_id, course_id=course.id, title="Quiz 2", is_published=True)
    practice = Exam(academy_id=academy_id, course_id=course.id, title="P", kind=ExamKind.practice, is_published=True)
    db_session.add_all([quiz1, quiz2, practice])
    db_session.flush()
    questions = []
    for exam in (quiz2, practice):
        for i in range(3):
            q = ExamQuestion(exam_id=exam.id, question_type=QuestionType.text_mcq, position=i, lesson_id=lesson.id)
            db_session.add(q)
            db_session.flush()
            choices = [ExamChoice(question_id=q.id, label=lab, is_correct=lab == ChoiceLabel.A) for lab in (ChoiceLabel.A, ChoiceLabel.B)]
            db_session.add_all(choices)
            db_session.flush()
            questions.append((exam, q, choices))
    now = utcnow()

    def attempt(user, exam, pct, *, ago, minutes=10, no=1):
        a = ExamAttempt(exam_id=exam.id, user_id=user.id, attempt_no=no, status=AttemptStatus.submitted, expires_at=now,
                        started_at=now - timedelta(days=ago, minutes=minutes), submitted_at=now - timedelta(days=ago), percentage=pct)
        db_session.add(a)
        db_session.flush()
        return a

    attempt(me, quiz1, 40, ago=3)
    first_try = attempt(me, quiz2, 20, ago=2)
    second = attempt(me, quiz2, 70, ago=1, minutes=3, no=2)
    first_try.superseded_by_id = second.id
    attempt(mate, quiz1, 60, ago=3)
    attempt(mate, quiz2, 90, ago=1)
    practice_try = attempt(me, practice, 0, ago=0)
    # quiz2's newest try: right, wrong, skipped. The practice try answers 2 (days only).
    q2 = [(q, c) for e, q, c in questions if e.id == quiz2.id]
    db_session.add_all([
        ExamAnswer(attempt_id=second.id, question_id=q2[0][0].id, choice_id=q2[0][1][0].id),
        ExamAnswer(attempt_id=second.id, question_id=q2[1][0].id, choice_id=q2[1][1][1].id),
    ])
    pq = [(q, c) for e, q, c in questions if e.id == practice.id]
    db_session.add_all([ExamAnswer(attempt_id=practice_try.id, question_id=q.id, choice_id=c[0].id) for q, c in pq[:2]])
    db_session.commit()

    overview = admin_client.get(f"/api/v1/admin/students/{me.id}/overview").json()
    file = overview["file"]
    # «كل النتايج», newest first (the replaced try stays listed): split, minutes against the exam's, the group.
    assert [(e["exam_title"], e["percentage"], e["correct"], e["wrong"], e["skipped"], e["minutes"], e["duration_minutes"], e["group_avg"])
            for e in overview["exams"]] == [
        ("Quiz 2", 70, 1, 1, 1, 3, 30, 80), ("Quiz 2", 20, 0, 0, 3, 10, 30, 80), ("Quiz 1", 40, 0, 0, 0, 10, 30, 50),
    ]
    assert [(p["title"], p["value"], p["group_avg"]) for p in file["trend"]] == [("Quiz 1", 40, 50), ("Quiz 2", 70, 80)]
    assert {k: file[k] for k in ("average", "group_average", "best_percentage", "best_title", "last_percentage", "last_change", "exams_count")} == {
        "average": 55, "group_average": 65, "best_percentage": 70, "best_title": "Quiz 2", "last_percentage": 70, "last_change": 30, "exams_count": 2,
    }
    assert file["stage_average"] == 55  # her own average in the group's stage, beside the group's
    # quiz1 has no questions; quiz2's try: 1 right, 1 wrong, 1 skipped; 13 minutes over 2 answers.
    assert (file["correct"], file["wrong"], file["skipped"], file["seconds_per_question"]) == (1, 1, 1, 390)
    assert [(x["title"], x["percentage"], x["easy"], x["medium"], x["hard"]) for x in file["lessons"]] == [("Linear", 33, None, 33, None)]
    assert len(file["days"]) == 56 and sum(d["answered"] for d in file["days"]) == 4
    assert [s["unlocked"] for s in file["stickers"]] == [True, True, False, False, False]
    assert file["next_sticker"]["name"] == "عاش يا بطل" and file["next_sticker"]["points_needed"] == 400
    assert (file["mistakes_total"], file["mistakes_closed"]) == (0, 0)

    # The query count stays the same with a longer history (one aggregated request, no N+1).
    from tests.test_query_counts import count_queries

    with count_queries(engine) as before:
        admin_client.get(f"/api/v1/admin/students/{me.id}/overview")
    for i in range(6):
        extra = Exam(academy_id=academy_id, course_id=course.id, title=f"Extra {i}", is_published=True)
        db_session.add(extra)
        db_session.flush()
        q = ExamQuestion(exam_id=extra.id, question_type=QuestionType.text_mcq, lesson_id=lesson.id)
        db_session.add(q)
        db_session.flush()
        a = attempt(me, extra, 50, ago=4 + i)
        db_session.add(ExamAnswer(attempt_id=a.id, question_id=q.id, choice_id=None))
    db_session.commit()
    with count_queries(engine) as after:
        assert admin_client.get(f"/api/v1/admin/students/{me.id}/overview").json()["file"]["exams_count"] == 8
    assert len(after) == len(before), (len(before), len(after))

    loner = _student(db_session, "TA-092303")
    db_session.commit()
    empty = admin_client.get(f"/api/v1/admin/students/{loner.id}/overview").json()["file"]
    assert (empty["trend"], empty["average"], empty["group_average"], empty["stickers"], len(empty["days"])) == ([], None, None, [], 56)
