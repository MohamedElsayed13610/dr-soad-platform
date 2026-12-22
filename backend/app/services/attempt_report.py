"""Attempt report (SPEC §6.4). One builder for the student's own report and the admin's view of any
student's report; both only once the attempt is graded (submitted or expired), so correct answers
never show while an attempt can still change (SECURITY.md A3)."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.errors import ConflictError
from app.models.courses import Lesson
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamKind, ExamQuestion
from app.models.identity import User
from app.schemas.attempt_report import AttemptReport, ReportChoice, ReportLesson, ReportQuestion
from app.services import files as files_svc

GRADED = (AttemptStatus.submitted, AttemptStatus.expired)
# SPEC §6.2 scaled score. P4 moves these into settings.
SCALED_BASE = 300
SCALED_PER_CORRECT = 10
SCALED_MAX = 800
REPORT_IMAGE_SECONDS = 3600


def scaled_score(correct: int) -> int:
    return min(SCALED_MAX, SCALED_BASE + correct * SCALED_PER_CORRECT)


def _pct(part: int, whole: int) -> int:
    return round(part * 100 / whole) if whole else 0


def build_report(db: Session, attempt: ExamAttempt) -> AttemptReport:
    if attempt.status not in GRADED:
        raise ConflictError(code="REPORT_NOT_READY", message="التقرير بيظهر بعد تسليم الامتحان")

    exam = db.scalar(
        select(Exam).where(Exam.id == attempt.exam_id)
        .options(selectinload(Exam.questions).selectinload(ExamQuestion.choices), joinedload(Exam.course))
    )
    questions = sorted(exam.questions, key=lambda q: q.position)
    answers = {a.question_id: a.choice_id for a in db.scalars(select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id))}
    lesson_ids = {q.lesson_id for q in questions if q.lesson_id}
    lesson_titles = dict(db.execute(select(Lesson.id, Lesson.title).where(Lesson.id.in_(lesson_ids))).all()) if lesson_ids else {}
    urls = files_svc.signed_urls(
        db, [q.image_file_id for q in questions] + [q.explanation_image_file_id for q in questions], expires_in=REPORT_IMAGE_SECONDS,
    )
    average = db.scalar(
        select(func.avg(ExamAttempt.percentage)).where(ExamAttempt.exam_id == exam.id, ExamAttempt.status.in_(GRADED))
    )
    student_name = db.scalar(select(User.full_name).where(User.id == attempt.user_id)) or ""

    lessons: dict[str, ReportLesson] = {}
    out_questions: list[ReportQuestion] = []
    counts = {"correct": 0, "wrong": 0, "skipped": 0}
    mistakes = 0
    for q in questions:
        if q.lesson_id:
            key, name = f"l{q.lesson_id}", lesson_titles.get(q.lesson_id) or q.topic
        else:
            key, name = f"t:{q.topic}", q.topic or "بدون درس"
        correct_choice = next((c for c in q.choices if c.is_correct), None)
        selected = answers.get(q.id)
        if selected is None:
            result = "skipped"
        elif correct_choice and selected == correct_choice.id:
            result = "correct"
        else:
            result = "wrong"
        counts[result] += 1
        if result != "correct" and q.bank_question_id:
            mistakes += 1

        lesson = lessons.setdefault(key, ReportLesson(
            key=key, lesson_id=q.lesson_id, name=name, correct=0, wrong=0, skipped=0, total=0, percentage=0,
        ))
        lesson.total += 1
        setattr(lesson, result, getattr(lesson, result) + 1)

        out_questions.append(ReportQuestion(
            id=q.id, position=q.position, lesson_key=key, lesson_name=name, prompt_text=q.prompt_text or None,
            image_url=urls.get(q.image_file_id) if q.image_file_id else None,
            choices=[ReportChoice(id=c.id, label=c.label.value, text=c.text or None) for c in sorted(q.choices, key=lambda c: c.label.value)],
            selected_choice_id=selected, correct_choice_id=correct_choice.id if correct_choice else None,
            result=result, points=q.points, explanation_text=q.explanation_text or "",
            explanation_image_url=urls.get(q.explanation_image_file_id) if q.explanation_image_file_id else None,
        ))
    for lesson in lessons.values():
        lesson.percentage = _pct(lesson.correct, lesson.total)

    mock = exam.kind == ExamKind.mock
    return AttemptReport(
        attempt_id=attempt.id, exam_id=exam.id, exam_title=exam.title, exam_kind=exam.kind.value,
        course_stage=exam.course.stage.value if exam.course else None, student_name=student_name,
        submitted_at=attempt.submitted_at, score_points=attempt.score_points or 0, total_points=attempt.total_points or 0,
        percentage=attempt.percentage or 0, passed=bool(attempt.passed),
        correct=counts["correct"], wrong=counts["wrong"], skipped=counts["skipped"], total=len(questions),
        scaled_score=scaled_score(counts["correct"]) if mock else None,
        scaled_base=SCALED_BASE, scaled_per_correct=SCALED_PER_CORRECT, scaled_max=SCALED_MAX,
        exam_average=round(average) if average is not None else None,
        # Practice quizzes resolve mistakes instead of adding them (SPEC §7).
        mistakes_added=0 if exam.kind == ExamKind.practice else mistakes,
        lessons=list(lessons.values()), questions=out_questions,
    )
