"""Mock exams (SPEC §6.2): template, the real exam's question images, the answer key, a lesson tag per
question (ranges), and "احفظ في البنك". Images and the key reuse the exam endpoints
(`question-images`, `answer-key`); this module adds what is mock-only."""

from __future__ import annotations

from fastapi import Request
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.core.errors import ConflictError, ValidationAppError
from app.models.academy import AcademySettings
from app.models.bank import BankChoice, BankQuestion, BankSourceKind
from app.models.courses import CourseStage, CourseTrack
from app.models.exams import Difficulty, Exam, ExamKind, ExamQuestion
from app.models.identity import User
from app.models.mistakes import StudentMistake
from app.schemas.exams import AdminExamDetail, LessonTagsIn, MockExamIn, SaveToBankOut
from app.services.audit import record_audit
from app.services.exam_builder import _course_and_group, _lessons
from app.services.exams import exam_detail

# SPEC §6.2 templates. sat_math needs exam sections (two modules × 22 questions × 35 minutes): P8.
TEMPLATES: dict[str, dict] = {
    "est1_math": {"questions": 50, "track": CourseTrack.est},
}
DEFAULT_TOPIC = "General"


def source_label(exam: Exam) -> str:
    return (exam.blueprint or {}).get("source_label") or exam.title


def _assert_mock(exam: Exam) -> None:
    if exam.kind != ExamKind.mock:
        raise ConflictError(code="NOT_A_MOCK", message="الامتحان ده مش موك")


def create_mock(db: Session, academy_id: int, payload: MockExamIn, actor: User, request: Request | None) -> AdminExamDetail:
    template = TEMPLATES.get(payload.template)
    if template is None:
        raise ValidationAppError(code="MOCK_TEMPLATE_LATER", message="موك الـ SAT (موديولين) جاي في مرحلة لاحقة")
    course = _course_and_group(db, academy_id, payload.course_id, payload.group_id)
    if course.track != template["track"] or course.stage != CourseStage.advanced:
        raise ValidationAppError(code="MOCK_COURSE_INVALID", message="الموك بيتعمل على مرحلة EST · أدفانسد")
    minutes = payload.duration_minutes or db.scalar(
        select(AcademySettings.est_mock_minutes).where(AcademySettings.academy_id == academy_id)
    ) or 70
    label = payload.source_label.strip()
    exam = Exam(
        academy_id=academy_id, kind=ExamKind.mock, title=(payload.title or label).strip(), course_id=course.id,
        group_id=payload.group_id, duration_minutes=minutes, is_published=False, created_by=actor.id,
        blueprint={"template": payload.template, "questions": template["questions"], "source_label": label},
    )
    db.add(exam)
    db.flush()
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.mock.create", entity_type="exam", entity_id=str(exam.id),
                 summary={"title": exam.title, "template": payload.template}, request=request)
    db.commit()
    return exam_detail(db, exam)


def _questions(db: Session, exam: Exam) -> list[ExamQuestion]:
    return list(db.scalars(
        select(ExamQuestion).where(ExamQuestion.exam_id == exam.id).options(selectinload(ExamQuestion.choices))
        .order_by(ExamQuestion.position).execution_options(populate_existing=True)
    ).all())


def tag_lessons(db: Session, academy_id: int, exam: Exam, payload: LessonTagsIn, actor: User, request: Request | None) -> AdminExamDetail:
    """"Q1–Q5 → lesson X". Later ranges win where they overlap. Tags only feed reports and «تحليلاتي»,
    so they can change after students took the mock."""
    _assert_mock(exam)
    questions = _questions(db, exam)
    if not questions:
        raise ValidationAppError(code="EXAM_HAS_NO_QUESTIONS", message="ارفعي صور الأسئلة الأول")
    last = len(questions)
    for r in payload.ranges:
        if r.to_position > last:
            raise ValidationAppError(code="RANGE_OUT_OF_EXAM", message=f"الموك فيه {last} سؤال بس")
    titles = _lessons(db, academy_id, exam.course, sorted({r.lesson_id for r in payload.ranges if r.lesson_id}))
    for r in payload.ranges:
        for q in questions[r.from_position - 1 : r.to_position]:
            q.lesson_id = r.lesson_id
            q.topic = (titles[r.lesson_id] if r.lesson_id else DEFAULT_TOPIC)[:120]
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.mock.tag", entity_type="exam", entity_id=str(exam.id),
                 summary={"ranges": [r.model_dump() for r in payload.ranges]}, request=request)
    db.commit()
    return exam_detail(db, exam)


def save_to_bank(db: Session, academy_id: int, exam: Exam, actor: User, request: Request | None) -> SaveToBankOut:
    """"احفظ في البنك": every tagged question becomes a `real_exam` bank question (source label + its
    number), sharing the image file, and the mock's question is linked to it, so «أخطائي» and the
    builder can use it. Untagged questions are skipped and listed; saving twice adds nothing."""
    _assert_mock(exam)
    questions = _questions(db, exam)
    if not questions:
        raise ValidationAppError(code="EXAM_HAS_NO_QUESTIONS", message="ارفعي صور الأسئلة الأول")
    missing_key = [q.position for q in questions if sum(1 for c in q.choices if c.is_correct) != 1]
    if missing_key:
        raise ConflictError(
            code="MOCK_KEY_MISSING", message="حطي مفتاح الإجابة الأول", details={"question_numbers": missing_key},
        )
    label = source_label(exam)
    saved, already, without_lesson = 0, 0, []
    for q in questions:
        if q.bank_question_id:
            already += 1
            continue
        if not q.lesson_id:
            without_lesson.append(q.position)
            continue
        bq = BankQuestion(
            academy_id=academy_id, lesson_id=q.lesson_id, track=exam.course.track, prompt_text=q.prompt_text or "",
            image_file_id=q.image_file_id, difficulty=q.difficulty or Difficulty.medium,
            explanation_text=q.explanation_text or "", explanation_image_file_id=q.explanation_image_file_id,
            source_kind=BankSourceKind.real_exam, source_label=label[:120], source_number=q.position, created_by=actor.id,
        )
        bq.choices = [BankChoice(label=c.label, text=c.text or "", is_correct=c.is_correct) for c in q.choices]
        db.add(bq)
        db.flush()
        q.bank_question_id = bq.id
        # Mistakes kept by this exam question now belong to the bank question too, so a later miss
        # of it anywhere reopens the same one (foundation rule 1.3.3). The bank question is new, so
        # nobody has a mistake on it yet.
        db.execute(
            update(StudentMistake).where(StudentMistake.exam_question_id == q.id, StudentMistake.bank_question_id.is_(None))
            .values(bank_question_id=bq.id)
        )
        saved += 1
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.mock.save_to_bank", entity_type="exam", entity_id=str(exam.id),
                 summary={"saved": saved, "already": already, "without_lesson": len(without_lesson)}, request=request)
    db.commit()
    return SaveToBankOut(saved=saved, already_in_bank=already, without_lesson=without_lesson, exam=exam_detail(db, exam))
