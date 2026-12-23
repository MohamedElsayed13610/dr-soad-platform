"""Question bank (SPEC §5, design Admin-Bank).

A question belongs to one lesson of its track's Basics course (lesson = topic); its track comes
from that course. Ways in: one by one, many images + one answer key, an Excel sheet
(services/bank_excel.py). A question already used in an exam is archived instead of deleted, so
exam history keeps its source (P3)."""

from __future__ import annotations

from fastapi import Request
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import NotFoundError, ValidationAppError
from app.models.bank import BankChoice, BankQuestion, BankQuestionType, BankSourceKind
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, Section
from app.models.exams import ChoiceLabel, Difficulty, ExamQuestion
from app.models.files import File, FilePurpose
from app.models.identity import User
from app.schemas.bank import (
    LABELS,
    BankBulkImagesIn,
    BankChoiceIn,
    BankChoiceOut,
    BankCourseOut,
    BankLessonOut,
    BankLessonsOut,
    BankQuestionIn,
    BankQuestionOut,
    BankQuestionsOut,
    BankQuestionUpdate,
)
from app.services import files as files_svc
from app.services.answer_key import parse_answer_key
from app.services.audit import record_audit

LIST_LIMIT = 500


# ------------------------------------------------------------------------------------ lessons ----

def lesson_or_error(db: Session, academy_id: int, lesson_id: int) -> tuple[Lesson, Course]:
    """The lesson must belong to a Basics course of this academy (SPEC §5)."""
    row = db.execute(
        select(Lesson, Course)
        .join(Section, Section.id == Lesson.section_id)
        .join(Course, Course.id == Section.course_id)
        .where(Lesson.id == lesson_id, Course.academy_id == academy_id)
    ).first()
    if row is None:
        raise NotFoundError(code="LESSON_NOT_FOUND", message="الدرس ده مش موجود")
    lesson, course = row
    if course.stage != CourseStage.basics:
        raise ValidationAppError(code="BANK_LESSON_NOT_BASICS", message="أسئلة البنك بتتحط على دروس البيزكس بس")
    return lesson, course


def lessons_with_counts(db: Session, academy_id: int, track: str) -> BankLessonsOut:
    rows = db.execute(
        select(Course.id, Course.title, Lesson.id, Lesson.title)
        .select_from(Course)
        .join(Section, Section.course_id == Course.id)
        .join(Lesson, Lesson.section_id == Section.id)
        .where(Course.academy_id == academy_id, Course.track == CourseTrack(track), Course.stage == CourseStage.basics)
        .order_by(Course.title, Course.id, Section.position, Section.id, Lesson.position, Lesson.id)
    ).all()
    # Per lesson and difficulty: the bank screen shows the total, the exam builder the split (SPEC §6.1).
    counts: dict[int | None, int] = {}
    split: dict[int | None, dict[str, int]] = {}
    for lesson_id, difficulty, n in db.execute(
        select(BankQuestion.lesson_id, BankQuestion.difficulty, func.count())
        .where(BankQuestion.academy_id == academy_id, BankQuestion.track == CourseTrack(track), BankQuestion.is_archived.is_(False))
        .group_by(BankQuestion.lesson_id, BankQuestion.difficulty)
    ).all():
        counts[lesson_id] = counts.get(lesson_id, 0) + n
        split.setdefault(lesson_id, {"easy": 0, "medium": 0, "hard": 0})[difficulty.value] = n
    courses: dict[int, BankCourseOut] = {}
    for course_id, course_title, lesson_id, lesson_title in rows:
        course = courses.setdefault(course_id, BankCourseOut(id=course_id, title=course_title, lessons=[]))
        course.lessons.append(BankLessonOut(
            id=lesson_id, title=lesson_title, count=counts.get(lesson_id, 0),
            by_difficulty=split.get(lesson_id, {"easy": 0, "medium": 0, "hard": 0}),
        ))
    return BankLessonsOut(track=track, courses=list(courses.values()), no_lesson_count=counts.get(None, 0))  # type: ignore[arg-type]


# ---------------------------------------------------------------------------------- questions ----

def _correct(q: BankQuestion) -> str | None:
    return next((c.label.value for c in q.choices if c.is_correct), None)


def _to_out(q: BankQuestion, lesson_titles: dict[int, str], used: dict[int, int], urls: dict[str, str]) -> BankQuestionOut:
    return BankQuestionOut(
        id=q.id, lesson_id=q.lesson_id, lesson_title=lesson_titles.get(q.lesson_id) if q.lesson_id else None,
        track=q.track.value, question_type=q.question_type.value, prompt_text=q.prompt_text,
        image_file_id=q.image_file_id, image_url=urls.get(q.image_file_id) if q.image_file_id else None,
        difficulty=q.difficulty.value, explanation_text=q.explanation_text,
        explanation_image_file_id=q.explanation_image_file_id,
        explanation_image_url=urls.get(q.explanation_image_file_id) if q.explanation_image_file_id else None,
        source_kind=q.source_kind.value, source_label=q.source_label, source_number=q.source_number,
        choices=[BankChoiceOut(label=c.label.value, text=c.text, is_correct=c.is_correct) for c in sorted(q.choices, key=lambda c: c.label.value)],
        correct_label=_correct(q), used_in_exams=used.get(q.id, 0), created_at=q.created_at,
    )


def _outs(db: Session, questions: list[BankQuestion]) -> list[BankQuestionOut]:
    """Lesson titles, exam usage and image URLs for a page of questions: three queries in all."""
    if not questions:
        return []
    ids = [q.id for q in questions]
    lesson_ids = {q.lesson_id for q in questions if q.lesson_id}
    titles = dict(db.execute(select(Lesson.id, Lesson.title).where(Lesson.id.in_(lesson_ids))).all()) if lesson_ids else {}
    used = dict(
        db.execute(
            select(ExamQuestion.bank_question_id, func.count(distinct(ExamQuestion.exam_id)))
            .where(ExamQuestion.bank_question_id.in_(ids))
            .group_by(ExamQuestion.bank_question_id)
        ).all()
    )
    urls = files_svc.signed_urls(db, [f for q in questions for f in (q.image_file_id, q.explanation_image_file_id)], expires_in=3600)
    return [_to_out(q, titles, used, urls) for q in questions]


def list_questions(
    db: Session, academy_id: int, *, track: str, lesson_id: int | None, no_lesson: bool,
    difficulty: str | None, source: str | None,
) -> BankQuestionsOut:
    stmt = select(BankQuestion).where(
        BankQuestion.academy_id == academy_id, BankQuestion.track == CourseTrack(track), BankQuestion.is_archived.is_(False)
    )
    if no_lesson:
        stmt = stmt.where(BankQuestion.lesson_id.is_(None))
    elif lesson_id is not None:
        stmt = stmt.where(BankQuestion.lesson_id == lesson_id)
    if difficulty:
        stmt = stmt.where(BankQuestion.difficulty == Difficulty(difficulty))
    if source:
        stmt = stmt.where(BankQuestion.source_kind == BankSourceKind(source))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    questions = db.scalars(
        stmt.options(selectinload(BankQuestion.choices)).order_by(BankQuestion.created_at.desc(), BankQuestion.id.desc()).limit(LIST_LIMIT)
    ).all()
    return BankQuestionsOut(items=_outs(db, list(questions)), total=total)


def get_question_or_404(db: Session, academy_id: int, question_id: int) -> BankQuestion:
    q = db.scalar(
        select(BankQuestion)
        .where(BankQuestion.id == question_id, BankQuestion.academy_id == academy_id, BankQuestion.is_archived.is_(False))
        .options(selectinload(BankQuestion.choices))
    )
    if q is None:
        raise NotFoundError(code="BANK_QUESTION_NOT_FOUND", message="السؤال ده مش موجود")
    return q


def question_out(db: Session, q: BankQuestion) -> BankQuestionOut:
    return _outs(db, [q])[0]


def _check_image(db: Session, academy_id: int, file_id: str | None) -> None:
    if file_id:
        files_svc.require_file(db, academy_id, file_id, FilePurpose.question_image)


def _set_choices(q: BankQuestion, choices: list[BankChoiceIn] | None, correct: str) -> None:
    """Always A–D. Texts change only when `choices` is given (a missing label becomes empty)."""
    texts = {c.label: c.text.strip() for c in choices} if choices is not None else None
    existing = {c.label.value: c for c in q.choices}
    for label in LABELS:
        choice = existing.get(label)
        if choice is None:
            choice = BankChoice(label=ChoiceLabel(label))
            q.choices.append(choice)
        if texts is not None:
            choice.text = texts.get(label, "")
        choice.is_correct = label == correct


def _assert_complete(q: BankQuestion) -> None:
    # A text-only question needs its four choices written out; an image carries them.
    if not q.prompt_text.strip() and not q.image_file_id:
        raise ValidationAppError(code="BANK_QUESTION_EMPTY", message="اكتبي نص السؤال أو ارفعي صورة")
    if not q.image_file_id and any(not c.text.strip() for c in q.choices):
        raise ValidationAppError(code="BANK_CHOICES_REQUIRED", message="السؤال من غير صورة محتاج الاختيارات الأربعة مكتوبة")


def create_question(db: Session, academy_id: int, payload: BankQuestionIn, actor: User, request: Request | None) -> BankQuestion:
    lesson, course = lesson_or_error(db, academy_id, payload.lesson_id)
    _check_image(db, academy_id, payload.image_file_id)
    _check_image(db, academy_id, payload.explanation_image_file_id)
    q = BankQuestion(
        academy_id=academy_id, lesson_id=lesson.id, track=course.track, question_type=BankQuestionType.mcq,
        prompt_text=payload.prompt_text.strip(), image_file_id=payload.image_file_id, difficulty=Difficulty(payload.difficulty),
        explanation_text=payload.explanation_text.strip(), explanation_image_file_id=payload.explanation_image_file_id,
        source_kind=BankSourceKind(payload.source_kind), source_label=payload.source_label.strip(),
        source_number=payload.source_number, created_by=actor.id, choices=[],
    )
    _set_choices(q, payload.choices, payload.correct_label)
    _assert_complete(q)
    db.add(q)
    db.flush()
    record_audit(db, academy_id=academy_id, actor=actor, action="bank.question.create", entity_type="bank_question", entity_id=str(q.id), summary={"lesson_id": lesson.id}, request=request)
    db.commit()
    return get_question_or_404(db, academy_id, q.id)


def update_question(db: Session, academy_id: int, q: BankQuestion, payload: BankQuestionUpdate, actor: User, request: Request | None) -> BankQuestion:
    sent = payload.model_fields_set
    if "lesson_id" in sent and payload.lesson_id is not None:
        lesson, course = lesson_or_error(db, academy_id, payload.lesson_id)
        q.lesson_id, q.track = lesson.id, course.track
    if "prompt_text" in sent and payload.prompt_text is not None:
        q.prompt_text = payload.prompt_text.strip()
    for field in ("image_file_id", "explanation_image_file_id"):
        if field in sent:
            value = getattr(payload, field)
            _check_image(db, academy_id, value)
            setattr(q, field, value)
    if "difficulty" in sent and payload.difficulty:
        q.difficulty = Difficulty(payload.difficulty)
    if "explanation_text" in sent and payload.explanation_text is not None:
        q.explanation_text = payload.explanation_text.strip()
    if "source_kind" in sent and payload.source_kind:
        q.source_kind = BankSourceKind(payload.source_kind)
    if "source_label" in sent and payload.source_label is not None:
        q.source_label = payload.source_label.strip()
    if "source_number" in sent:
        q.source_number = payload.source_number
    if payload.choices is not None or payload.correct_label is not None:
        _set_choices(q, payload.choices, payload.correct_label or _correct(q) or "A")
    _assert_complete(q)
    record_audit(db, academy_id=academy_id, actor=actor, action="bank.question.update", entity_type="bank_question", entity_id=str(q.id), summary={"fields": sorted(sent)}, request=request)
    db.commit()
    return get_question_or_404(db, academy_id, q.id)


def delete_question(db: Session, academy_id: int, q: BankQuestion, actor: User, request: Request | None) -> bool:
    """True when the question was archived (already used in an exam) rather than deleted."""
    used = db.scalar(select(func.count()).select_from(ExamQuestion).where(ExamQuestion.bank_question_id == q.id)) or 0
    record_audit(db, academy_id=academy_id, actor=actor, action="bank.question.archive" if used else "bank.question.delete", entity_type="bank_question", entity_id=str(q.id), summary={"used": used}, request=request)
    if used:
        q.is_archived = True
    else:
        db.delete(q)
    db.commit()
    return bool(used)


# ----------------------------------------------------------------------- images + answer key ----

def bulk_images(db: Session, academy_id: int, payload: BankBulkImagesIn, actor: User, request: Request | None) -> int:
    """Way 2 (SPEC §5): N uploaded images + a key like ABDCA…, one question per image, in order."""
    lesson, course = lesson_or_error(db, academy_id, payload.lesson_id)
    if len(set(payload.file_ids)) != len(payload.file_ids):
        raise ValidationAppError(code="BANK_DUPLICATE_IMAGES", message="في صورة متكررة")
    key = parse_answer_key(payload.answer_key)
    if not key.ok:
        raise ValidationAppError(code="ANSWER_KEY_INVALID", message=key.errors[0] if key.errors else "مفتاح الإجابة مش مظبوط", details={"errors": key.errors})
    if len(key.letters) != len(payload.file_ids):
        raise ValidationAppError(
            code="ANSWER_KEY_COUNT_MISMATCH",
            message=f"عدد الإجابات ({len(key.letters)}) لازم يساوي عدد الصور ({len(payload.file_ids)})",
        )
    files = {
        f.id: f
        for f in db.scalars(select(File).where(File.id.in_(payload.file_ids))).all()
        if f.academy_id == academy_id and f.purpose == FilePurpose.question_image
    }
    if len(files) != len(payload.file_ids):
        raise ValidationAppError(code="FILE_INVALID", message="في صورة مش مناسبة، ارفعيها من جديد")
    for file_id, letter in zip(payload.file_ids, key.letters):
        q = BankQuestion(
            academy_id=academy_id, lesson_id=lesson.id, track=course.track, question_type=BankQuestionType.mcq,
            image_file_id=file_id, difficulty=Difficulty(payload.difficulty), source_kind=BankSourceKind(payload.source_kind),
            source_label=payload.source_label.strip(), created_by=actor.id,
            choices=[BankChoice(label=ChoiceLabel(label), is_correct=label == letter) for label in LABELS],
        )
        db.add(q)
    record_audit(db, academy_id=academy_id, actor=actor, action="bank.question.bulk_images", entity_type="lesson", entity_id=str(lesson.id), summary={"count": len(payload.file_ids)}, request=request)
    db.commit()
    return len(payload.file_ids)
