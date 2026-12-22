"""P6 part 3: the reports screen (design Admin-Reports): group performance, attendance grid, exam
results, subscriptions, and their Excel / PDF exports."""
import io
from datetime import datetime, timezone

from openpyxl import load_workbook

from app.db.scope import get_default_academy_id
from app.models.exams import AttemptStatus, ExamAttempt
from app.models.groups import GroupMembership, StudentGroup
from app.models.identity import StudentProfile
from app.models.live import AttendanceRecord, AttendanceSource, AttendanceStatus, LiveSession
from tests.test_appearance import _assistant_client, _student_client
from tests.test_groups_p1 import _course
from tests.test_live_sessions import _make_student
from tests.test_query_counts import count_queries
from tests.test_student_exams import _create_exam_via_api
from tests.helpers import enroll

R = "/api/v1/admin/reports"
NOV = "2026-11"


def _at(day, hour=15):
    return datetime(2026, 11, day, hour, tzinfo=timezone.utc)


def _setup(db, admin_client):
    academy_id = get_default_academy_id(db)
    course = _course(db, "EST I", lessons=1)
    group = StudentGroup(academy_id=academy_id, name="EST بيزكس · السبت", course_id=course.id, schedule_text="السبت 5 م")
    db.add(group)
    db.flush()
    a, b, c, outsider = (_make_student(db, code) for code in ("RP-0001", "RP-0002", "RP-0003", "RP-0009"))
    a.full_name, b.full_name, c.full_name, outsider.full_name = "أحمد", "بسنت", "جودي", "خارجي"
    for s in (a, b, c):
        db.add(GroupMembership(group_id=group.id, user_id=s.id))
        enroll(db, s.id, course.id)
    s1, s2 = (
        LiveSession(academy_id=academy_id, course_id=course.id, group_id=group.id, title=t, join_url="https://zoom.us/j/1",
                    starts_at=_at(d), ends_at=_at(d, 17), is_active=True, attendance_finalized_at=_at(d, 18))
        for t, d in (("Variables", 10), ("Equations", 20))
    )
    db.add_all([s1, s2])
    db.flush()
    for user, session, status in ((a, s1, "present"), (a, s2, "present"), (b, s1, "late"), (b, s2, "absent"), (c, s1, "absent")):
        db.add(AttendanceRecord(live_session_id=session.id, user_id=user.id, status=AttendanceStatus(status), source=AttendanceSource.self_join))
    db.commit()
    exam = _create_exam_via_api(admin_client, course.id, title="Quiz · Variables")
    for user, pct in ((a, 90), (b, 60), (b, 70), (outsider, 95)):
        db.add(ExamAttempt(exam_id=exam["id"], user_id=user.id, status=AttemptStatus.submitted, expires_at=_at(15), submitted_at=_at(15),
                           score_points=pct // 10, total_points=10, percentage=pct, passed=pct >= 50))
    db.get(StudentProfile, a.id).subscription_expires_at = _at(25)
    db.get(StudentProfile, outsider.id).subscription_expires_at = _at(5)
    db.commit()
    return group, exam, (a, b, c, outsider)


def test_group_performance_and_attendance_grid(admin_client, db_session, engine):
    group, _exam, (a, b, c, _o) = _setup(db_session, admin_client)
    with count_queries(engine) as statements:
        perf = admin_client.get(f"{R}/group-performance", params={"group_id": group.id, "month": NOV})
    assert perf.status_code == 200, perf.text
    assert len(statements) <= 15, len(statements)
    body = perf.json()
    assert [(q["title"], q["average"], q["students"]) for q in body["quizzes"]] == [("Quiz · Variables", 80, 2)]  # best of B's two
    assert [(s["full_name"], s["average"], s["attendance"], s["status"]) for s in body["students"]] == [
        ("أحمد", 90, 100, "excellent"), ("بسنت", 70, 50, "follow_up"), ("جودي", None, 0, "none"),
    ]

    grid = admin_client.get(f"{R}/group-attendance", params={"group_id": group.id, "month": NOV}).json()
    assert [s["title"] for s in grid["sessions"]] == ["Variables", "Equations"]
    assert [(r["full_name"], r["cells"], r["rate"]) for r in grid["rows"]] == [
        ("أحمد", ["present", "present"], 100), ("بسنت", ["late", "absent"], 50), ("جودي", ["absent", None], 0),
    ]
    assert grid["average"] == 50
    # Another month is empty, a bad month is refused.
    assert admin_client.get(f"{R}/group-attendance", params={"group_id": group.id, "month": "2026-10"}).json()["sessions"] == []
    bad = admin_client.get(f"{R}/group-performance", params={"group_id": group.id, "month": "11-2026x"})
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "INVALID_MONTH"


def test_exam_results_and_subscriptions(admin_client, db_session):
    group, exam, _students = _setup(db_session, admin_client)
    in_group = admin_client.get(f"{R}/exam-results", params={"exam_id": exam["id"], "group_id": group.id}).json()
    assert [(r["full_name"], r["rank"], r["percentage"]) for r in in_group["rows"]] == [("أحمد", 1, 90), ("بسنت", 2, 70), ("جودي", None, None)]
    assert (in_group["taken"], in_group["average"]) == (2, 80)
    everyone = admin_client.get(f"{R}/exam-results", params={"exam_id": exam["id"]}).json()
    assert [r["full_name"] for r in everyone["rows"]] == ["خارجي", "أحمد", "بسنت"]

    subs = admin_client.get(f"{R}/subscriptions", params={"month": NOV}).json()
    assert [(r["full_name"], r["group_name"], r["status"]) for r in subs["rows"]] == [("خارجي", None, "expired"), ("أحمد", group.name, "expired")]
    only_group = admin_client.get(f"{R}/subscriptions", params={"month": NOV, "group_id": group.id}).json()
    assert [r["full_name"] for r in only_group["rows"]] == ["أحمد"]


def test_exports_and_permissions(admin_client, db_session):
    group, exam, _students = _setup(db_session, admin_client)
    xlsx = admin_client.get(f"{R}/export.xlsx", params={"kind": "performance", "group_id": group.id, "month": NOV})
    assert xlsx.status_code == 200 and "spreadsheetml" in xlsx.headers["content-type"]
    ws = load_workbook(io.BytesIO(xlsx.content)).active
    cells = [c.value for row in ws.iter_rows() for c in row]
    assert "أداء الجروب · EST بيزكس · السبت" in cells and "أحمد" in cells and "ممتاز" in cells
    for kind, extra in (("attendance", {"group_id": group.id}), ("exam", {"exam_id": exam["id"]}), ("subscriptions", {})):
        pdf = admin_client.get(f"{R}/export.pdf", params={"kind": kind, "month": NOV, **extra})
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF"), (kind, pdf.text[:200])
    missing = admin_client.get(f"{R}/export.pdf", params={"kind": "performance", "month": NOV})
    assert missing.status_code == 422 and missing.json()["error"]["code"] == "GROUP_REQUIRED"

    assistant = _assistant_client(db_session)
    assert assistant.get(f"{R}/group-performance", params={"group_id": group.id, "month": NOV}).status_code == 200
    student = _student_client(db_session)
    assert student.get(f"{R}/group-performance", params={"group_id": group.id, "month": NOV}).status_code == 403
    assert student.get(f"{R}/export.xlsx", params={"kind": "subscriptions"}).status_code == 403


def test_monthly_parent_report_admin_list_parent_view_and_pdf(admin_client, db_session, engine):
    from app.models.parents import StudentNote
    from tests.test_appearance import _authed
    from tests.test_parents_p6 import _change_password

    group, _exam, (a, b, _c, _o) = _setup(db_session, admin_client)
    db_session.add_all([
        StudentNote(user_id=a.id, body="ممتاز في الجبر", visible_to_parent=True, created_at=_at(12)),
        StudentNote(user_id=a.id, body="داخلي", visible_to_parent=False, created_at=_at(12)),
        StudentNote(user_id=a.id, body="ملاحظة ديسمبر", visible_to_parent=True, created_at=datetime(2026, 12, 2, tzinfo=timezone.utc)),
    ])
    db_session.commit()
    portal = admin_client.post(f"/api/v1/admin/students/{a.id}/parent-portal", json={"name": "أ. والد", "phone": "01007778889"}).json()

    with count_queries(engine) as statements:
        listed = admin_client.get(f"{R}/parent-reports", params={"group_id": group.id, "month": NOV})
    assert listed.status_code == 200, listed.text
    assert len(statements) <= 20, len(statements)
    rows = {r["report"]["full_name"]: r for r in listed.json()["rows"]}
    ra, rb = rows["أحمد"], rows["بسنت"]
    assert (ra["portal"], ra["opened"], rb["portal"]) == (True, False, False)
    assert (ra["report"]["attended"], ra["report"]["sessions"], ra["report"]["average"], ra["report"]["exams_count"]) == (2, 2, 90, 1)
    assert ra["report"]["summary"] == "حضور كل الحصص الشهر ده."
    assert (rb["report"]["attended"], rb["report"]["sessions"], rb["report"]["average"]) == (1, 2, 70)
    assert rb["report"]["summary"] == "غياب حصة 20 نوفمبر."
    assert [n["body"] for n in ra["report"]["notes"]] == ["ممتاز في الجبر"]  # shared, and in November only

    parent = _authed("01007778889", portal["generated_code"])
    _change_password(parent, portal["generated_code"])
    mine = parent.get("/api/v1/parent/report", params={"child_id": a.id, "month": NOV})
    assert mine.status_code == 200 and mine.json()["summary"] == "حضور كل الحصص الشهر ده." and "داخلي" not in mine.text
    pdf = parent.get("/api/v1/parent/report.pdf", params={"child_id": a.id, "month": NOV})
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    other = parent.get("/api/v1/parent/report", params={"child_id": b.id, "month": NOV})
    assert other.status_code == 404 and other.json()["error"]["code"] == "CHILD_NOT_FOUND"
    again = admin_client.get(f"{R}/parent-reports", params={"group_id": group.id, "month": NOV}).json()
    assert {r["report"]["full_name"]: r["opened"] for r in again["rows"]}["أحمد"] is True

    admin_pdf = admin_client.get(f"{R}/parent-reports/{a.id}.pdf", params={"month": NOV})
    assert admin_pdf.status_code == 200 and admin_pdf.content.startswith(b"%PDF")
    xlsx = admin_client.get(f"{R}/export.xlsx", params={"kind": "parents", "group_id": group.id, "month": NOV})
    cells = [c.value for row in load_workbook(io.BytesIO(xlsx.content)).active.iter_rows() for c in row]
    assert "اتفتح" in cells and "مفيش بوابة" in cells
    assert _student_client(db_session).get(f"{R}/parent-reports", params={"group_id": group.id}).status_code == 403


def test_monthly_summary_wording():
    from app.services.monthly_report import summary_text

    absences = [datetime(2026, 11, 20, 15, tzinfo=timezone.utc), datetime(2026, 11, 27, 15, tzinfo=timezone.utc)]
    assert summary_text(["Linear Equations"], ["Lesson 4", "Lesson 3", "Lesson 9"], absences, 8) == (
        "مستوى كويس جداً في Linear Equations. محتاج مراجعة في Lesson 4 و Lesson 3. غياب 2 حصص: 20 نوفمبر، 27 نوفمبر."
    )
    assert summary_text([], [], [], 4) == "حضور كل الحصص الشهر ده."
    assert summary_text([], [], [], 0) == "لسه مفيش بيانات كفاية الشهر ده."
