"""«أخطائي» page and review quizzes (SPEC §7). Tracking on grading lives in mistakes_track.py.

A mistake is a bank question (bank_question_id) or, for a question that isn't in the bank, the exam
question itself (exam_question_id, foundation rule 1.3.3). The page never sends the right answer
of an open mistake (rule 1.3.4): she sees it in the practice quiz's report, once she has answered."""

from __future__ import annotations

import random

from fastapi import Request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.core.errors import ConflictError
from app.core.time import utcnow
from app.models.bank import BankQuestion
from app.models.courses import Course, Lesson, Section
from app.models.exams import Exam, ExamAttempt, ExamChoice, ExamKind, ExamQuestion, QuestionType
from app.models.identity import User
from app.models.mistakes import RESOLVE_STREAK, StudentMistake
from app.schemas.mistakes import MistakeItem, MistakeLesson, MistakesOut, PracticeIn
from app.schemas.student_exams import AttemptPayload
from app.services import files as files_svc
from app.services import student_exams as exams_svc
from app.services.audit import record_audit
from app.services.exam_builder import _copy

ITEMS_CAP = 300
NO_LESSON = "من غير درس"
IMAGE_SECONDS = 3600


def practice_minutes(count: int) -> int:
    """Two minutes a question, between 10 and 100."""
    return max(10, min(100, count * 2))


# The exam question an exam-only mistake points at, and its exam (aliases: the page also joins the
# exam question it was last missed in).
OwnQ = aliased(ExamQuestion, name="own_q")
OwnExam = aliased(Exam, name="own_exam")


def _joined(stmt):
    return (
        stmt.outerjoin(BankQuestion, BankQuestion.id == StudentMistake.bank_question_id)
        .outerjoin(OwnQ, OwnQ.id == StudentMistake.exam_question_id)
        .outerjoin(OwnExam, OwnExam.id == OwnQ.exam_id)
    )


def _mine(user: User, academy_id: int):
    # Archived bank questions are retired by the teacher, so they leave «أخطائي» too.
    return (
        StudentMistake.user_id == user.id,
        or_(
            and_(BankQuestion.academy_id == academy_id, BankQuestion.is_archived.is_(False)),
            and_(StudentMistake.bank_question_id.is_(None), OwnExam.academy_id == academy_id),
        ),
    )


def overview(db: Session, academy_id: int, user: User) -> MistakesOut:
    mine = _mine(user, academy_id)
    is_open = StudentMistake.resolved_at.is_(None)
    open_count, resolved_count = db.execute(_joined(
        select(func.count().filter(is_open), func.count().filter(StudentMistake.resolved_at.isnot(None))).select_from(StudentMistake)
    ).where(*mine)).one()

    lessons = [
        MistakeLesson(lesson_id=lesson_id or 0, title=title or NO_LESSON, open=n)
        for lesson_id, title, n in db.execute(
            _joined(select(StudentMistake.lesson_id, Lesson.title, func.count()).select_from(StudentMistake))
            .outerjoin(Lesson, Lesson.id == StudentMistake.lesson_id)
            .where(*mine, is_open).group_by(StudentMistake.lesson_id, Lesson.title)
            .order_by(func.count().desc(), Lesson.title)
        ).all()
    ]

    rows = db.execute(
        _joined(select(
            StudentMistake, func.coalesce(BankQuestion.prompt_text, OwnQ.prompt_text), func.coalesce(BankQuestion.image_file_id, OwnQ.image_file_id),
            Lesson.title, Exam.title, ExamQuestion.position,
        ).select_from(StudentMistake))
        .outerjoin(Lesson, Lesson.id == StudentMistake.lesson_id)
        .outerjoin(ExamQuestion, ExamQuestion.id == StudentMistake.source_exam_question_id)
        .outerjoin(Exam, Exam.id == ExamQuestion.exam_id)
        .where(*mine, is_open)
        .order_by(StudentMistake.updated_at.desc(), StudentMistake.id.desc())
        .limit(ITEMS_CAP)
    ).all()
    urls = files_svc.signed_urls(db, [row[2] for row in rows], expires_in=IMAGE_SECONDS)

    items = [
        MistakeItem(
            id=m.id, lesson_id=m.lesson_id or 0, lesson_title=lesson_title or NO_LESSON, prompt_text=prompt or None,
            image_url=urls.get(image_id) if image_id else None, your_label=m.last_answer_label,
            source_exam_title=exam_title, source_position=position, correct_streak=m.correct_streak,
        )
        for m, prompt, image_id, lesson_title, exam_title, position in rows
    ]
    return MistakesOut(
        open_count=open_count, resolved_count=resolved_count, lessons=lessons, items=items,
        items_capped=open_count > len(items), resolve_streak=RESOLVE_STREAK,
    )


def _course_id(db: Session, academy_id: int, lesson_ids: list[int], picked: list[StudentMistake]) -> int:
    """The practice quiz hangs off the course of its first lesson, else of the exam the first
    question was missed in."""
    if lesson_ids:
        course_id = db.scalar(
            select(Section.course_id).join(Lesson, Lesson.section_id == Section.id).join(Course, Course.id == Section.course_id)
            .where(Lesson.id.in_(lesson_ids), Course.academy_id == academy_id).limit(1)
        )
        if course_id:
            return course_id
    source_ids = [m.source_exam_question_id for m in picked if m.source_exam_question_id]
    attempt_ids = [m.first_attempt_id for m in picked if m.first_attempt_id]
    course_id = db.scalar(
        select(Exam.course_id).where(
            Exam.academy_id == academy_id,
            or_(
                Exam.id.in_(select(ExamQuestion.exam_id).where(ExamQuestion.id.in_(source_ids))),
                Exam.id.in_(select(ExamAttempt.exam_id).where(ExamAttempt.id.in_(attempt_ids))),
            ),
        ).limit(1)
    )
    if not course_id:
        raise ConflictError(code="PRACTICE_EMPTY", message="مفيش أسئلة تتراجع في الدروس دي")
    return course_id


def _copy_exam_question(src: ExamQuestion, exam_id: int, position: int, lesson_title: str) -> ExamQuestion:
    """A practice copy of a question that isn't in the bank; source_question_id lets grading resolve
    the mistake (mistakes_track._practice)."""
    q = ExamQuestion(
        exam_id=exam_id, position=position, points=1, source_question_id=src.id,
        question_type=QuestionType.image_mcq if src.image_file_id else QuestionType.text_mcq,
        prompt_text=src.prompt_text, image_file_id=src.image_file_id, lesson_id=src.lesson_id,
        topic=(lesson_title or "General")[:120], difficulty=src.difficulty,
        explanation_text=src.explanation_text, explanation_image_file_id=src.explanation_image_file_id,
    )
    ordered = sorted(src.choices, key=lambda c: c.label.value)
    q.choices = [ExamChoice(label=c.label, text=c.text, position=i, is_correct=c.is_correct) for i, c in enumerate(ordered)]
    return q


def create_practice(db: Session, academy_id: int, user: User, payload: PracticeIn, request: Request | None) -> AttemptPayload:
    """SPEC §7: a personal practice quiz from her open mistakes in the chosen lessons, started at once."""
    lesson_ids = [i for i in payload.lesson_ids if i]
    lesson_filter = [StudentMistake.lesson_id.in_(lesson_ids)] if lesson_ids else []
    if 0 in payload.lesson_ids:
        lesson_filter.append(StudentMistake.lesson_id.is_(None))
    candidates = db.scalars(
        _joined(select(StudentMistake)).where(*_mine(user, academy_id), StudentMistake.resolved_at.is_(None), or_(*lesson_filter))
    ).all()
    if not candidates:
        raise ConflictError(code="PRACTICE_EMPTY", message="مفيش أسئلة تتراجع في الدروس دي")

    order = {lesson_id: i for i, lesson_id in enumerate(payload.lesson_ids)}
    picked = random.sample(list(candidates), min(payload.count, len(candidates)))
    picked.sort(key=lambda m: order.get(m.lesson_id or 0, 0))

    bank_ids = [m.bank_question_id for m in picked if m.bank_question_id]
    bank = {
        q.id: q for q in db.scalars(
            select(BankQuestion).where(BankQuestion.id.in_(bank_ids)).options(selectinload(BankQuestion.choices))
        ).all()
    } if bank_ids else {}
    own_ids = [m.exam_question_id for m in picked if not m.bank_question_id]
    own = {
        q.id: q for q in db.scalars(
            select(ExamQuestion).where(ExamQuestion.id.in_(own_ids)).options(selectinload(ExamQuestion.choices))
        ).all()
    } if own_ids else {}
    titles = dict(db.execute(select(Lesson.id, Lesson.title).where(Lesson.id.in_(lesson_ids))).all()) if lesson_ids else {}
    used = [titles[i] for i in lesson_ids if i in titles and any(m.lesson_id == i for m in picked)]
    title = (" · ".join(used) or NO_LESSON)[:180]

    now = utcnow()
    exam = Exam(
        academy_id=academy_id, course_id=_course_id(db, academy_id, lesson_ids, picked), group_id=None, title=title,
        description="", kind=ExamKind.practice, owner_user_id=user.id, created_by=user.id,
        duration_minutes=practice_minutes(len(picked)), passing_score=0, max_attempts=1,
        is_published=True, published_at=now,
    )
    db.add(exam)
    db.flush()
    for position, m in enumerate(picked, start=1):
        lesson_title = titles.get(m.lesson_id or 0, NO_LESSON)
        if m.bank_question_id:
            db.add(_copy(bank[m.bank_question_id], exam.id, position, lesson_title))
        else:
            db.add(_copy_exam_question(own[m.exam_question_id], exam.id, position, lesson_title))
    record_audit(
        db, academy_id=academy_id, actor=user, action="mistakes.practice", entity_type="exam", entity_id=str(exam.id),
        summary={"questions": len(picked), "lessons": payload.lesson_ids}, request=request,
    )
    db.commit()
    return exams_svc.start_or_resume(db, academy_id, user, exam.id, request)
