"""Endpoint benchmark: p50/p95 latency and SQL statements per request (P-SEC "fewer requests").

Seeds a realistic single-teacher dataset (dev data only, no real students) into a SEPARATE database
and calls the main screen endpoints in-process with TestClient, so the numbers compare app + DB
work before/after a change (no network, no browser).

Run (needs the drsoad Postgres container; never point it at a real or shared database):
    docker exec drsoad-postgres createdb -U drsoad drsoad_bench   # once
    scripts/bench-backend-docker.sh            # or: BENCH_DATABASE_URL=... python -m bench.bench_endpoints

The database named in BENCH_DATABASE_URL is wiped (drop_all + migrations) on every run, so the URL
must end in "_bench".
"""

from __future__ import annotations

import json
import os
import re
import statistics
import sys
import time
from datetime import timedelta

BENCH_URL = os.environ.get("BENCH_DATABASE_URL", "postgresql+psycopg://drsoad:drsoad@localhost:5432/drsoad_bench")
if not BENCH_URL.rsplit("/", 1)[-1].endswith("_bench"):
    sys.exit("BENCH_DATABASE_URL must name a *_bench database (it is wiped on every run)")
os.environ["DATABASE_URL"] = BENCH_URL
os.environ.setdefault("SECRET_KEY", "bench-secret-key-not-for-production-0000")
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")

from alembic import command as alembic_command  # noqa: E402
from alembic.config import Config as AlembicConfig  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import event, insert, select, text  # noqa: E402

import app.db.scope as scope_module  # noqa: E402
import app.models  # noqa: E402, F401
from app.core.config import settings  # noqa: E402
from app.core.rate_limit import rate_limiter  # noqa: E402
from app.core.search import normalize_search_text  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.core.time import utcnow  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.scope import get_default_academy_id  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.courses import Course, CourseAccent, Lesson, LessonProgress, Section  # noqa: E402
from app.models.exams import (  # noqa: E402
    AttemptStatus,
    ChoiceLabel,
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamChoice,
    ExamQuestion,
    QuestionType,
    SubmitSource,
)
from app.models.groups import GroupCourseEnrollment, GroupMembership, StudentGroup  # noqa: E402
from app.models.identity import AdminProfile, GradeLevel, StudentProfile, SubscriptionStatus, User, UserRole  # noqa: E402
from app.models.live import AttendanceRecord, AttendanceSource, AttendanceStatus, LiveSession  # noqa: E402
from app.models.notifications import Announcement, AnnouncementTarget  # noqa: E402

STUDENTS = int(os.environ.get("BENCH_STUDENTS", "300"))
GROUPS = 6
SECTIONS, LESSONS_PER_SECTION = 4, 6
EXAMS, QUESTIONS = 10, 20
SESSIONS = 30
REQUESTS = int(os.environ.get("BENCH_REQUESTS", "60"))
PASSWORD = "Bench123!pass"


def _reset_schema() -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS citext"))
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    Base.metadata.drop_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))
    cfg = AlembicConfig(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(os.path.dirname(__file__), "..", "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.database_url)
    alembic_command.upgrade(cfg, "head")
    scope_module._DEFAULT_ACADEMY_ID = None


def _seed() -> dict:
    now = utcnow()
    pw = hash_password(PASSWORD)
    with SessionLocal() as db:
        academy_id = get_default_academy_id(db)
        admin = User(academy_id=academy_id, role=UserRole.admin, full_name="Bench Admin", email="admin@bench.dev", password_hash=pw)
        db.add(admin)
        db.flush()
        db.add(AdminProfile(user_id=admin.id, is_primary=True))

        users = [
            {"academy_id": academy_id, "role": UserRole.student, "full_name": f"طالب {i}", "full_name_search": normalize_search_text(f"طالب {i}"),
             "student_code": f"DS-{900000 + i:06d}", "password_hash": pw, "must_change_password": False, "is_active": True}
            for i in range(1, STUDENTS + 1)
        ]
        student_ids = list(db.scalars(insert(User).returning(User.id), users))
        db.execute(insert(StudentProfile), [
            {"user_id": uid, "grade_level": GradeLevel.g11, "subscription_status": SubscriptionStatus.active,
             "subscription_expires_at": now + timedelta(days=120), "guardian_phone": "01000000000", "admin_notes": ""}
            for uid in student_ids
        ])

        courses = []
        for title, track in (("EST Math Basics", "est"), ("SAT Math Basics", "sat")):
            course = Course(academy_id=academy_id, title=title, title_search=normalize_search_text(title), track=track, accent=CourseAccent.rose, is_published=True)
            db.add(course)
            db.flush()
            courses.append(course)
            for s in range(SECTIONS):
                section = Section(course_id=course.id, title=f"Unit {s + 1}", position=s + 1)
                db.add(section)
                db.flush()
                db.add_all([Lesson(section_id=section.id, title=f"Lesson {s + 1}.{n + 1}", position=n + 1, recording_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ") for n in range(LESSONS_PER_SECTION)])
        db.flush()

        groups = []
        for g in range(GROUPS):
            group = StudentGroup(academy_id=academy_id, name=f"Group {g + 1}", name_search=f"group {g + 1}")
            db.add(group)
            db.flush()
            groups.append(group)
            db.add(GroupCourseEnrollment(group_id=group.id, course_id=courses[g % 2].id))
        db.flush()
        db.execute(insert(GroupMembership), [{"group_id": groups[i % GROUPS].id, "user_id": uid} for i, uid in enumerate(student_ids)])

        course_lessons = {c.id: list(db.scalars(select(Lesson.id).join(Section).where(Section.course_id == c.id))) for c in courses}
        progress = []
        for i, uid in enumerate(student_ids):
            lessons = course_lessons[courses[(i % GROUPS) % 2].id]
            for lid in lessons[: 8 + (i % 12)]:
                progress.append({"user_id": uid, "lesson_id": lid, "completed": True, "completed_at": now - timedelta(days=3)})
        db.execute(insert(LessonProgress), progress)

        exams = []
        for e in range(EXAMS):
            course = courses[e % 2]
            exam = Exam(academy_id=academy_id, course_id=course.id, title=f"Quiz {e + 1}", duration_minutes=30, max_attempts=1,
                        is_published=True, published_at=now - timedelta(days=10), starts_at=now - timedelta(days=10), ends_at=now + timedelta(days=30))
            db.add(exam)
            db.flush()
            for q in range(QUESTIONS):
                question = ExamQuestion(exam_id=exam.id, question_type=QuestionType.text_mcq, position=q + 1, prompt_text=f"Q{q + 1}", topic=f"Topic {q % 5}", points=1)
                db.add(question)
                db.flush()
                db.add_all([ExamChoice(question_id=question.id, label=label, text=label.value, is_correct=(label == ChoiceLabel.A)) for label in ChoiceLabel])
            exams.append(exam)
        db.flush()

        questions = {e.id: list(db.execute(select(ExamQuestion.id).where(ExamQuestion.exam_id == e.id).order_by(ExamQuestion.position)).scalars()) for e in exams}
        correct_choice = dict(db.execute(select(ExamChoice.question_id, ExamChoice.id).where(ExamChoice.label == ChoiceLabel.A)).all())
        wrong_choice = dict(db.execute(select(ExamChoice.question_id, ExamChoice.id).where(ExamChoice.label == ChoiceLabel.B)).all())
        attempts = []
        for i, uid in enumerate(student_ids):
            course_id = courses[(i % GROUPS) % 2].id
            for exam in exams[:6]:
                if exam.course_id != course_id:
                    continue
                score = 10 + (i * 7 + exam.id) % 11
                attempts.append({"exam_id": exam.id, "user_id": uid, "attempt_no": 1, "status": AttemptStatus.submitted,
                                 "started_at": now - timedelta(days=5, minutes=40), "expires_at": now - timedelta(days=5, minutes=10),
                                 "submitted_at": now - timedelta(days=5, minutes=15), "submit_source": SubmitSource.student,
                                 "score_points": score, "total_points": QUESTIONS, "percentage": score * 100 // QUESTIONS, "passed": score >= 10})
        attempt_rows = list(db.execute(insert(ExamAttempt).returning(ExamAttempt.id, ExamAttempt.exam_id, ExamAttempt.score_points), attempts).all())
        answers = []
        for attempt_id, exam_id, score in attempt_rows:
            for n, qid in enumerate(questions[exam_id]):
                ok = n < score
                answers.append({"attempt_id": attempt_id, "question_id": qid, "choice_id": correct_choice[qid] if ok else wrong_choice[qid],
                                "client_seq": n + 1, "is_correct": ok, "awarded_points": 1 if ok else 0})
        db.execute(insert(ExamAnswer), answers)

        sessions = []
        for s in range(SESSIONS):
            start = now - timedelta(days=SESSIONS - s, hours=2)
            sessions.append(LiveSession(academy_id=academy_id, course_id=courses[s % 2].id, group_id=groups[s % GROUPS].id, title=f"Live {s + 1}",
                                        join_url="https://zoom.us/j/123", starts_at=start, ends_at=start + timedelta(hours=1), attendance_finalized_at=start + timedelta(hours=2)))
        db.add_all(sessions)
        db.flush()
        members = {}
        for i, uid in enumerate(student_ids):
            members.setdefault(groups[i % GROUPS].id, []).append(uid)
        records = []
        for s in sessions:
            for k, uid in enumerate(members[s.group_id]):
                status = [AttendanceStatus.present, AttendanceStatus.present, AttendanceStatus.late, AttendanceStatus.absent][(k + s.id) % 4]
                records.append({"live_session_id": s.id, "user_id": uid, "status": status, "source": AttendanceSource.self_join if status != AttendanceStatus.absent else AttendanceSource.finalize,
                                "joined_at": s.starts_at + timedelta(minutes=3) if status != AttendanceStatus.absent else None, "note": ""})
        db.execute(insert(AttendanceRecord), records)

        db.add_all([Announcement(academy_id=academy_id, title=f"إعلان {a}", body="نص", target_type=AnnouncementTarget.all, created_by=admin.id) for a in range(8)])
        db.commit()
        first_student = student_ids[0]
        attempt_id = db.scalar(select(ExamAttempt.id).where(ExamAttempt.user_id == first_student).order_by(ExamAttempt.id))
        return {
            "student_code": f"DS-{900001:06d}", "course_id": courses[0].id, "attempt_id": attempt_id,
            "exam_id": exams[0].id, "session_id": sessions[-2].id,
            "rows": {"students": STUDENTS, "attempts": len(attempt_rows), "answers": len(answers), "attendance": len(records), "progress": len(progress)},
        }


class _QueryCounter:
    def __init__(self) -> None:
        self.count = 0
        self.statements: list[str] = []

    def __call__(self, conn, cursor, statement, *args, **kwargs) -> None:
        self.count += 1
        self.statements.append(" ".join(statement.split())[:220])


# BENCH_SQL_TRACE=dashboard,groups prints every statement of one request to endpoints whose path
# contains one of those words (to find N+1 patterns).
TRACE = [t for t in os.environ.get("BENCH_SQL_TRACE", "").split(",") if t]


def _login(client: TestClient, identifier: str) -> dict:
    response = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"x-csrf-token": client.cookies.get("csrf_token") or ""}


def _measure(client: TestClient, path: str, counter: _QueryCounter) -> dict:
    for _ in range(3):  # warm-up
        r = client.get(path)
        assert r.status_code == 200, f"{path} -> {r.status_code} {r.text[:200]}"
    times, queries = [], []
    for _ in range(REQUESTS):
        counter.count = 0
        t0 = time.perf_counter()
        client.get(path)
        times.append((time.perf_counter() - t0) * 1000)
        queries.append(counter.count)
    if any(t in path for t in TRACE):
        counter.count, counter.statements = 0, []
        client.get(path)
        print(f"\n--- SQL for {path} ({counter.count}) ---")
        for n, sql in enumerate(counter.statements, 1):
            print(f"{n:>3}. {sql}")
    times.sort()
    p95 = times[max(0, int(round(0.95 * len(times))) - 1)]
    # Median statements per request: background jobs (APScheduler) share the engine and can land in
    # a single request's count, so the max is reported separately.
    return {"path": path, "p50_ms": round(statistics.median(times), 1), "p95_ms": round(p95, 1),
            "queries": int(statistics.median(queries)), "queries_max": max(queries)}


def main() -> None:
    _reset_schema()
    info = _seed()
    rate_limiter_reset = getattr(rate_limiter, "clear", None)
    counter = _QueryCounter()
    event.listen(engine, "before_cursor_execute", counter)
    results = []
    student_paths = [
        "/api/v1/auth/me", "/api/v1/public/branding", "/api/v1/me/dashboard", "/api/v1/me/courses",
        f"/api/v1/me/courses/{info['course_id']}", "/api/v1/me/lessons", "/api/v1/me/exams",
        f"/api/v1/me/attempts/{info['attempt_id']}", "/api/v1/me/live-sessions", "/api/v1/me/notifications",
    ]
    student_paths += [p for p in os.environ.get("BENCH_EXTRA_STUDENT", "").split(",") if p]
    admin_paths = [
        "/api/v1/admin/dashboard", "/api/v1/admin/students?page_size=25", "/api/v1/admin/reports/students?page_size=25",
        "/api/v1/admin/exams", f"/api/v1/admin/exams/{info['exam_id']}/results", f"/api/v1/admin/live-sessions/{info['session_id']}/attendance",
        "/api/v1/admin/groups", "/api/v1/admin/courses",
    ]
    admin_paths += [p for p in os.environ.get("BENCH_EXTRA_ADMIN", "").split(",") if p]
    with TestClient(app) as client:
        _login(client, info["student_code"])
        for path in student_paths:
            results.append({"who": "student", **_measure(client, path, counter)})
        client.cookies.clear()
        if rate_limiter_reset:
            rate_limiter_reset()
        _login(client, "admin@bench.dev")
        for path in admin_paths:
            results.append({"who": "admin", **_measure(client, path, counter)})
    event.remove(engine, "before_cursor_execute", counter)

    print(f"dataset: {json.dumps(info['rows'])}, {REQUESTS} timed requests per endpoint\n")
    print("| who | endpoint | p50 ms | p95 ms | SQL / request (median) | max |")
    print("|---|---|---|---|---|---|")
    for r in results:
        path = re.sub(r"/\d+(?=/|$|\?)", "/{id}", r["path"].replace("/api/v1", ""))
        print(f"| {r['who']} | `{path}` | {r['p50_ms']} | {r['p95_ms']} | {r['queries']} | {r['queries_max']} |")
    out = os.environ.get("BENCH_JSON")
    if out:
        with open(out, "w", encoding="utf-8") as fh:
            json.dump({"rows": info["rows"], "results": results}, fh, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
