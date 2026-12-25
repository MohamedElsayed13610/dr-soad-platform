"""Admin exam authoring: CRUD, questions, answer-key, publish/lock, delete (ARCHITECTURE.md §5.3).

Editing locks once any attempt exists (spec §4): question add/delete/reorder and any scoring
field (points/choices/correct answer) are blocked; non-scoring metadata (topic, difficulty,
prompt_text) stays editable. This is enforced once, in _assert_not_locked() and the scoring-field
check in update_question(), rather than scattered per-endpoint, so it can't drift.
"""

from __future__ import annotations

import re
from datetime import datetime

from fastapi import Request
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.time import utcnow
from app.models.courses import Course
from app.models.exams import (
    ChoiceLabel,
    Difficulty,
    Exam,
    ExamAttempt,
    ExamChoice,
    ExamKind,
    ExamQuestion,
    QuestionType,
)
from app.models.files import File, FilePurpose
from app.models.groups import StudentGroup
from app.models.identity import User
from app.services import storage_r2
from app.services.answer_key import parse_answer_key
from app.services.audit import record_audit
from app.services.excel_safe import save_workbook
from app.schemas.common import Page
from app.schemas.exams import (
    AdminExamDetail,
    AdminExamRow,
    AnswerKeyPreviewOut,
    ExamChoiceOut,
    ExamDeletePreview,
    ExamIn,
    ExamPatch,
    ExamQuestionOut,
    ExamResultLatestOut,
    ExamResultRow,
    QuestionImageMeta,
    QuestionPatch,
    TextQuestionIn,
)
from app.services.exam_scope import scored


# --------------------------------------------------------------------------------- helpers ----

def _state_of(exam: Exam, now: datetime | None = None) -> str:
    now = now or utcnow()
    if not exam.is_published:
        return "draft"
    if exam.ends_at and now > exam.ends_at:
        return "ended"
    if exam.starts_at and now < exam.starts_at:
        return "upcoming"
    return "available"


_DIGIT_RE = re.compile(r"(\d+)")


def _natural_sort_key(name: str) -> list:
    return [int(part) if part.isdigit() else part.lower() for part in _DIGIT_RE.split(name)]


def _has_attempts(db: Session, exam_id: int) -> bool:
    return bool(db.scalar(select(ExamAttempt.id).where(ExamAttempt.exam_id == exam_id).limit(1)))


def _assert_not_locked(db: Session, exam: Exam, action: str) -> None:
    if _has_attempts(db, exam.id):
        raise ConflictError(
            code="EXAM_LOCKED",
            message=f"لا يمكن {action} بعد بدء محاولات الطلاب في هذا الامتحان",
        )


def _readiness_issues(exam: Exam) -> list[int]:
    issues = []
    for q in sorted(exam.questions, key=lambda q: q.position):
        if sum(1 for c in q.choices if c.is_correct) != 1:
            issues.append(q.position)
    return issues


def template_size(exam: Exam) -> int | None:
    """How many questions a mock's template asks for (SPEC §6.2: est1_math = 50); None otherwise."""
    if exam.kind != ExamKind.mock or not exam.blueprint:
        return None
    return exam.blueprint.get("questions")


def _assert_room(db: Session, exam: Exam, adding: int) -> None:
    size = template_size(exam)
    if size is None:
        return
    have = db.scalar(select(func.count()).select_from(ExamQuestion).where(ExamQuestion.exam_id == exam.id)) or 0
    if have + adding > size:
        raise ValidationAppError(
            code="MOCK_FULL", message=f"الموك ده {size} سؤال: فيه {have} ومش هينفع نزود {adding}",
            details={"have": have, "size": size},
        )


def _assert_publish_ready(exam: Exam) -> None:
    if not exam.questions:
        raise ConflictError(code="EXAM_NOT_READY", message="لا يمكن نشر امتحان بدون أسئلة", details={"question_numbers": []})
    size = template_size(exam)
    if size is not None and len(exam.questions) != size:
        raise ConflictError(
            code="MOCK_COUNT_MISMATCH", message=f"الموك لازم يبقى فيه {size} سؤال (فيه دلوقتي {len(exam.questions)})",
            details={"question_numbers": []},
        )
    issues = _readiness_issues(exam)
    if issues:
        raise ConflictError(
            code="EXAM_NOT_READY",
            message="بعض الأسئلة ليس لها إجابة صحيحة واحدة بالضبط",
            details={"question_numbers": issues},
        )


# ------------------------------------------------------------------------------------ list ----

def list_exams(db: Session, academy_id: int, q: str | None, course_id: int | None, state: str | None, page: int, page_size: int) -> Page[AdminExamRow]:
    # A student's own practice quizzes (أخطائي, SPEC §7) never show in the admin lists.
    stmt = select(Exam).where(Exam.academy_id == academy_id, Exam.kind != ExamKind.practice)
    if q:
        stmt = stmt.where(Exam.title.ilike(f"%{q.strip()}%"))
    if course_id:
        stmt = stmt.where(Exam.course_id == course_id)
    exams = db.scalars(stmt.order_by(Exam.created_at.desc())).all()

    now = utcnow()
    filtered = [e for e in exams if not state or _state_of(e, now) == state]
    total = len(filtered)
    page_items = filtered[(page - 1) * page_size: (page - 1) * page_size + page_size]
    if not page_items:
        return Page[AdminExamRow](items=[], total=total, page=page, page_size=page_size)

    exam_ids = [e.id for e in page_items]
    courses = {cid: (title, track, stage) for cid, title, track, stage in db.execute(
        select(Course.id, Course.title, Course.track, Course.stage).where(Course.id.in_({e.course_id for e in page_items}))
    ).all()}
    course_titles = {cid: c[0] for cid, c in courses.items()}
    group_ids = {e.group_id for e in page_items if e.group_id}
    group_names = dict(db.execute(select(StudentGroup.id, StudentGroup.name).where(StudentGroup.id.in_(group_ids))).all()) if group_ids else {}

    qc_rows = db.execute(
        select(ExamQuestion.exam_id, func.count(ExamQuestion.id), func.coalesce(func.sum(ExamQuestion.points), 0))
        .where(ExamQuestion.exam_id.in_(exam_ids)).group_by(ExamQuestion.exam_id)
    ).all()
    question_counts = {row[0]: row[1] for row in qc_rows}
    total_points_map = {row[0]: int(row[2]) for row in qc_rows}

    attempts_count_map: dict[int, int] = {}
    avg_score_map: dict[int, float | None] = {}
    locked_count_map: dict[int, int] = {}
    if exam_ids:
        # Foundation rule 1.3.9: «حلّوه» is how many students handed it in (submitted, or handed in by
        # the clock), each once; a running, locked or replaced try is not "solved".
        handed_in = ExamAttempt.status.in_(("submitted", "expired"))
        counts = db.execute(
            select(ExamAttempt.exam_id, func.count(distinct(ExamAttempt.user_id)))
            .where(ExamAttempt.exam_id.in_(exam_ids), handed_in).group_by(ExamAttempt.exam_id)
        ).all()
        attempts_count_map = {row[0]: row[1] for row in counts}
        submitted = db.execute(
            select(ExamAttempt.exam_id, func.avg(ExamAttempt.percentage))
            .where(ExamAttempt.exam_id.in_(exam_ids), handed_in)
            .group_by(ExamAttempt.exam_id)
        ).all()
        avg_score_map = {row[0]: float(row[1]) if row[1] is not None else None for row in submitted}
        locked = db.execute(
            select(ExamAttempt.exam_id, func.count(ExamAttempt.id))
            .where(ExamAttempt.exam_id.in_(exam_ids), ExamAttempt.status == "locked")
            .group_by(ExamAttempt.exam_id)
        ).all()
        locked_count_map = {row[0]: row[1] for row in locked}

    items = [
        AdminExamRow(
            id=e.id, title=e.title, kind=e.kind.value, course_title=course_titles.get(e.course_id, ""),
            track=courses[e.course_id][1].value if e.course_id in courses and courses[e.course_id][1] else None,
            stage=courses[e.course_id][2].value if e.course_id in courses and courses[e.course_id][2] else None,
            duration_minutes=e.duration_minutes or 0,
            group_name=group_names.get(e.group_id) if e.group_id else None,
            state=_state_of(e, now), question_count=question_counts.get(e.id, 0), total_points=total_points_map.get(e.id, 0),
            attempts_count=attempts_count_map.get(e.id, 0), average_score=avg_score_map.get(e.id), locked_count=locked_count_map.get(e.id, 0),
            starts_at=e.starts_at, ends_at=e.ends_at,
        )
        for e in page_items
    ]
    return Page[AdminExamRow](items=items, total=total, page=page, page_size=page_size)


# ---------------------------------------------------------------------------------- detail ----

def get_exam_or_404(db: Session, academy_id: int, exam_id: int) -> Exam:
    # A student's practice quiz is hers alone (SPEC §7): not editable or listed by admins.
    exam = db.scalar(select(Exam).where(Exam.id == exam_id, Exam.academy_id == academy_id, scored()))
    if not exam:
        raise NotFoundError(code="EXAM_NOT_FOUND", message="الامتحان ده مش موجود")
    return exam


def exam_detail(db: Session, exam: Exam) -> AdminExamDetail:
    # populate_existing=True: the same selectinload-staleness issue fixed in services/courses.py
    # Phase 3 -- multiple mutations return the tree within one request/session.
    exam = db.scalar(
        select(Exam).where(Exam.id == exam.id)
        .options(
            selectinload(Exam.questions).selectinload(ExamQuestion.choices),
            selectinload(Exam.questions).selectinload(ExamQuestion.image_file),
        )
        .execution_options(populate_existing=True)
    )
    course = db.get(Course, exam.course_id)
    group = db.get(StudentGroup, exam.group_id) if exam.group_id else None
    questions = sorted(exam.questions, key=lambda q: q.position)

    from app.services import files as files_svc

    # One query for every image's file row (was one per question).
    urls = files_svc.signed_urls(db, [f for q in questions for f in (q.image_file_id, q.explanation_image_file_id)], expires_in=3600)
    question_out = []
    for q in questions:
        question_out.append(ExamQuestionOut(
            id=q.id, question_type=q.question_type.value, position=q.position, prompt_text=q.prompt_text,
            image_url=urls.get(q.image_file_id) if q.image_file_id else None, topic=q.topic, difficulty=q.difficulty.value, points=q.points,
            choices=[ExamChoiceOut(id=c.id, label=c.label.value, text=c.text, is_correct=c.is_correct) for c in sorted(q.choices, key=lambda c: c.label.value)],
            lesson_id=q.lesson_id, bank_question_id=q.bank_question_id, explanation_text=q.explanation_text,
            explanation_image_url=urls.get(q.explanation_image_file_id) if q.explanation_image_file_id else None,
        ))

    return AdminExamDetail(
        id=exam.id, title=exam.title, description=exam.description, course_id=exam.course_id,
        course_title=course.title if course else "", group_id=exam.group_id, group_name=group.name if group else None,
        duration_minutes=exam.duration_minutes, passing_score=exam.passing_score,
        max_attempts=exam.max_attempts, starts_at=exam.starts_at, ends_at=exam.ends_at, is_published=exam.is_published,
        published_at=exam.published_at, state=_state_of(exam), has_attempts=_has_attempts(db, exam.id),
        question_count=len(questions), total_points=sum(q.points for q in questions), questions=question_out,
        kind=exam.kind.value, blueprint=exam.blueprint,
    )


# ------------------------------------------------------------------------------------ CRUD ----

def create_exam(db: Session, academy_id: int, payload: ExamIn, actor: User, request: Request | None) -> AdminExamDetail:
    if not db.scalar(select(Course.id).where(Course.id == payload.course_id, Course.academy_id == academy_id)):
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
    if payload.group_id and not db.scalar(select(StudentGroup.id).where(StudentGroup.id == payload.group_id, StudentGroup.academy_id == academy_id)):
        raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")

    exam = Exam(
        academy_id=academy_id, title=payload.title.strip(), description=payload.description.strip(),
        course_id=payload.course_id, group_id=payload.group_id,
        duration_minutes=payload.duration_minutes, passing_score=payload.passing_score, max_attempts=payload.max_attempts,
        starts_at=payload.starts_at, ends_at=payload.ends_at, is_published=False, created_by=actor.id,
    )
    db.add(exam)
    db.flush()
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.create", entity_type="exam", entity_id=str(exam.id), summary={"title": exam.title}, request=request)
    db.commit()
    return exam_detail(db, exam)


def update_exam(db: Session, academy_id: int, exam: Exam, payload: ExamPatch, actor: User, request: Request | None) -> AdminExamDetail:
    data = payload.model_dump(exclude_unset=True)
    if "course_id" in data and data["course_id"] is not None:
        if not db.scalar(select(Course.id).where(Course.id == data["course_id"], Course.academy_id == academy_id)):
            raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
        exam.course_id = data["course_id"]
    if "group_id" in data:
        if data["group_id"] and not db.scalar(select(StudentGroup.id).where(StudentGroup.id == data["group_id"], StudentGroup.academy_id == academy_id)):
            raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
        exam.group_id = data["group_id"]
    for field in ("title", "description"):
        if field in data and data[field] is not None:
            setattr(exam, field, data[field].strip())
    for field in ("duration_minutes", "passing_score", "max_attempts"):
        if field in data and data[field] is not None:
            setattr(exam, field, data[field])
    if "starts_at" in data:
        exam.starts_at = data["starts_at"]
    if "ends_at" in data:
        exam.ends_at = data["ends_at"]
    if exam.starts_at and exam.ends_at and exam.ends_at <= exam.starts_at:
        raise ConflictError(code="INVALID_TIME_RANGE", message="وقت النهاية لازم يكون بعد وقت البداية")

    record_audit(db, academy_id=academy_id, actor=actor, action="exam.update", entity_type="exam", entity_id=str(exam.id), summary=data, request=request)
    db.commit()
    return exam_detail(db, exam)


def delete_preview(db: Session, exam: Exam) -> ExamDeletePreview:
    from app.models.exams import ExamAnswer

    question_count = db.scalar(select(func.count()).where(ExamQuestion.exam_id == exam.id).select_from(ExamQuestion)) or 0
    attempt_ids = db.scalars(select(ExamAttempt.id).where(ExamAttempt.exam_id == exam.id)).all()
    answers_count = db.scalar(select(func.count()).where(ExamAnswer.attempt_id.in_(attempt_ids)).select_from(ExamAnswer)) if attempt_ids else 0
    return ExamDeletePreview(questions=question_count, attempts=len(attempt_ids), answers=answers_count or 0)


def delete_exam(db: Session, academy_id: int, exam: Exam, actor: User, request: Request | None) -> None:
    preview = delete_preview(db, exam)
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.delete", entity_type="exam", entity_id=str(exam.id), summary={"title": exam.title, **preview.model_dump()}, request=request)
    # Cascades questions/choices (and their image_file_id delete-queue triggers from Phase 1),
    # attempts/answers/events -- all ON DELETE CASCADE from the Phase 1 migration.
    db.delete(exam)
    db.commit()


# ------------------------------------------------------------------------------- publish ----

def publish_exam(db: Session, academy_id: int, exam: Exam, actor: User, request: Request | None) -> AdminExamDetail:
    exam = db.scalar(select(Exam).where(Exam.id == exam.id).options(selectinload(Exam.questions).selectinload(ExamQuestion.choices)).execution_options(populate_existing=True))
    _assert_publish_ready(exam)
    exam.is_published = True
    exam.published_at = utcnow()
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.publish", entity_type="exam", entity_id=str(exam.id), request=request)
    db.commit()
    return exam_detail(db, exam)


def unpublish_exam(db: Session, academy_id: int, exam: Exam, actor: User, request: Request | None) -> AdminExamDetail:
    exam.is_published = False
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.unpublish", entity_type="exam", entity_id=str(exam.id), request=request)
    db.commit()
    return exam_detail(db, exam)


# ----------------------------------------------------------------------------- questions ----

def add_text_question(db: Session, academy_id: int, exam: Exam, payload: TextQuestionIn, actor: User, request: Request | None) -> AdminExamDetail:
    _assert_not_locked(db, exam, "إضافة أسئلة")
    _assert_room(db, exam, 1)
    next_position = (db.scalar(select(func.max(ExamQuestion.position)).where(ExamQuestion.exam_id == exam.id)) or 0) + 1
    question = ExamQuestion(
        exam_id=exam.id, question_type=QuestionType.text_mcq, position=next_position, prompt_text=payload.prompt_text.strip(),
        topic=payload.topic.strip(), difficulty=Difficulty(payload.difficulty), points=payload.points,
    )
    db.add(question)
    db.flush()
    for choice in payload.choices:
        db.add(ExamChoice(question_id=question.id, label=ChoiceLabel(choice.label), text=choice.text.strip(), is_correct=(choice.label == payload.correct_label)))
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question.add_text", entity_type="exam", entity_id=str(exam.id), request=request)
    db.commit()
    return exam_detail(db, exam)


def add_image_questions(db: Session, academy_id: int, exam: Exam, files: list[tuple[str, bytes]], meta: QuestionImageMeta, actor: User, request: Request | None) -> AdminExamDetail:
    _assert_not_locked(db, exam, "إضافة أسئلة")
    if not files:
        raise ValidationAppError(code="NO_FILES", message="اختاري ملف واحد على الأقل")
    if len(files) > 10:
        raise ValidationAppError(code="TOO_MANY_FILES", message="حد أقصى 10 صور لكل طلب")
    _assert_room(db, exam, len(files))

    ordered = sorted(files, key=lambda item: _natural_sort_key(item[0]))
    next_position = db.scalar(select(func.max(ExamQuestion.position)).where(ExamQuestion.exam_id == exam.id)) or 0

    created = 0
    for filename, content in ordered:
        content_type, content = storage_r2.sanitize_upload("question_image", content)
        ext = storage_r2.ext_for_content_type(content_type)
        key = storage_r2.new_storage_key(academy_id, "question_image", ext)
        storage_r2.upload_bytes(settings.r2_bucket_files, key, content, content_type)
        file_row = File(
            academy_id=academy_id, bucket=settings.r2_bucket_files, storage_key=key, purpose=FilePurpose.question_image,
            content_type=content_type, size_bytes=len(content), original_name=(filename or "")[:255], uploaded_by=actor.id,
        )
        db.add(file_row)
        db.flush()
        next_position += 1
        question = ExamQuestion(
            exam_id=exam.id, question_type=QuestionType.image_mcq, position=next_position, image_file_id=file_row.id,
            topic=meta.topic.strip(), difficulty=Difficulty(meta.difficulty), points=meta.points,
        )
        db.add(question)
        db.flush()
        for label in ChoiceLabel:
            db.add(ExamChoice(question_id=question.id, label=label, text="", is_correct=False))
        created += 1

    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question.add_images", entity_type="exam", entity_id=str(exam.id), summary={"count": created}, request=request)
    db.commit()
    return exam_detail(db, exam)


def get_question_or_404(db: Session, question_id: int) -> ExamQuestion:
    question = db.scalar(select(ExamQuestion).where(ExamQuestion.id == question_id).options(selectinload(ExamQuestion.choices)))
    if not question:
        raise NotFoundError(code="QUESTION_NOT_FOUND", message="السؤال ده مش موجود")
    return question


def update_question(db: Session, academy_id: int, exam: Exam, question: ExamQuestion, payload: QuestionPatch, actor: User, request: Request | None) -> AdminExamDetail:
    data = payload.model_dump(exclude_unset=True)
    scoring_fields = {"points", "choices", "correct_label"}
    touched_scoring = scoring_fields & {k for k, v in data.items() if v is not None}
    if touched_scoring and _has_attempts(db, exam.id):
        raise ConflictError(
            code="EXAM_LOCKED", message="لا يمكن تعديل النقاط أو الإجابات بعد بدء محاولات الطلاب",
            details={"fields": sorted(touched_scoring)},
        )

    if "prompt_text" in data and data["prompt_text"] is not None:
        question.prompt_text = data["prompt_text"].strip()
    if "topic" in data and data["topic"] is not None:
        question.topic = data["topic"].strip()
    if "difficulty" in data and data["difficulty"] is not None:
        question.difficulty = Difficulty(data["difficulty"])
    if "points" in data and data["points"] is not None:
        question.points = data["points"]
    if "choices" in data and data["choices"] is not None:
        by_label = {c.label.value: c for c in question.choices}
        for choice_in in data["choices"]:
            row = by_label.get(choice_in["label"])
            if row:
                row.text = choice_in["text"].strip()
    if "correct_label" in data and data["correct_label"] is not None:
        for c in question.choices:
            c.is_correct = c.label.value == data["correct_label"]

    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question.update", entity_type="exam_question", entity_id=str(question.id), summary=data, request=request)
    db.commit()
    return exam_detail(db, exam)


def delete_question(db: Session, academy_id: int, exam: Exam, question: ExamQuestion, actor: User, request: Request | None) -> AdminExamDetail:
    _assert_not_locked(db, exam, "حذف الأسئلة")
    position = question.position
    db.delete(question)
    db.flush()
    remaining = db.scalars(select(ExamQuestion).where(ExamQuestion.exam_id == exam.id, ExamQuestion.position > position).order_by(ExamQuestion.position)).all()
    for q in remaining:
        q.position -= 1
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question.delete", entity_type="exam", entity_id=str(exam.id), request=request)
    db.commit()
    return exam_detail(db, exam)


def reorder_questions(db: Session, academy_id: int, exam: Exam, ids: list[int], actor: User, request: Request | None) -> AdminExamDetail:
    _assert_not_locked(db, exam, "إعادة ترتيب الأسئلة")
    questions = {q.id: q for q in exam.questions}
    if set(ids) != set(questions):
        raise ConflictError(code="ORDER_MISMATCH", message="قائمة الترتيب لا تطابق أسئلة الامتحان الحالية")
    for position, qid in enumerate(ids, start=1):
        questions[qid].position = position
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question.reorder", entity_type="exam", entity_id=str(exam.id), request=request)
    db.commit()
    return exam_detail(db, exam)


# ----------------------------------------------------------------------------- answer key ----

NO_QUESTIONS_MESSAGE = "ضيفي الأسئلة الأول وبعدين مفتاح الإجابة"


def preview_answer_key(exam: Exam, answers_text: str) -> AnswerKeyPreviewOut:
    result = parse_answer_key(answers_text)
    question_count = len(exam.questions)
    errors = list(result.errors)
    if result.ok and not question_count:
        errors.append(NO_QUESTIONS_MESSAGE)
    elif result.ok and len(result.letters) != question_count:
        errors.append(f"عدد الإجابات ({len(result.letters)}) لا يساوي عدد أسئلة الامتحان ({question_count})")
    return AnswerKeyPreviewOut(parsed=result.letters, count=len(result.letters), question_count=question_count, errors=errors)


def apply_answer_key(db: Session, academy_id: int, exam: Exam, answers_text: str, points_per_question: int | None, publish: bool, actor: User, request: Request | None) -> AdminExamDetail:
    _assert_not_locked(db, exam, "تعديل مفتاح الإجابة")
    result = parse_answer_key(answers_text)
    if not result.ok:
        raise ValidationAppError(code="ANSWER_KEY_INVALID", message=result.errors[0] if result.errors else "مفتاح الإجابة مش مظبوط", details={"errors": result.errors})

    exam = db.scalar(select(Exam).where(Exam.id == exam.id).options(selectinload(Exam.questions).selectinload(ExamQuestion.choices)).execution_options(populate_existing=True))
    letters = result.letters
    existing = sorted(exam.questions, key=lambda q: q.position)

    # The key only marks the correct choice of questions that already exist; it never creates any.
    if not existing:
        raise ValidationAppError(code="EXAM_HAS_NO_QUESTIONS", message=NO_QUESTIONS_MESSAGE)
    if len(existing) != len(letters):
        raise ValidationAppError(
            code="ANSWER_KEY_COUNT_MISMATCH",
            message=f"عدد الإجابات ({len(letters)}) لا يساوي عدد أسئلة الامتحان ({len(existing)})",
        )
    for question, letter in zip(existing, letters):
        for choice in question.choices:
            choice.is_correct = choice.label.value == letter
        if points_per_question is not None:
            question.points = points_per_question

    db.flush()
    if publish:
        exam = db.scalar(select(Exam).where(Exam.id == exam.id).options(selectinload(Exam.questions).selectinload(ExamQuestion.choices)).execution_options(populate_existing=True))
        _assert_publish_ready(exam)
        exam.is_published = True
        exam.published_at = utcnow()

    record_audit(db, academy_id=academy_id, actor=actor, action="exam.answer_key.apply", entity_type="exam", entity_id=str(exam.id), summary={"count": len(letters), "published": publish}, request=request)
    db.commit()
    return exam_detail(db, exam)


# ----------------------------------------------------------------------------------- results ----

def exam_results(db: Session, exam: Exam, status_filter: str | None) -> list[ExamResultRow]:
    """Every eligible student for this exam (the exam's audience -- course access intersected with
    its group when set, same rule as a live session's audience), not just the ones who attempted
    it, per ARCHITECTURE.md §5.2's /admin/exams/{id}/results (a student who never took it shows up
    as status="not_taken" with no attempts)."""
    from app.models.exams import AttemptStatus
    from app.services.live_sessions import audience_ids

    student_ids = audience_ids(db, exam.course_id, exam.group_id)
    if not student_ids:
        return []
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(student_ids)))}

    attempts = db.scalars(select(ExamAttempt).where(ExamAttempt.exam_id == exam.id, ExamAttempt.user_id.in_(student_ids))).all()
    by_user: dict[int, list[ExamAttempt]] = {}
    for a in attempts:
        by_user.setdefault(a.user_id, []).append(a)

    rows: list[ExamResultRow] = []
    for student_id in sorted(student_ids):
        user = users.get(student_id)
        if not user:
            continue
        user_attempts = by_user.get(student_id, [])
        terminal = [a for a in user_attempts if a.status in (AttemptStatus.submitted, AttemptStatus.expired)]
        is_locked = any(a.status == AttemptStatus.locked for a in user_attempts)
        attempts_used = len(terminal)
        best = max((a.percentage for a in terminal), default=None)
        latest = max(terminal, key=lambda a: a.submitted_at or utcnow(), default=None)

        if is_locked:
            row_status = "locked"
        elif attempts_used == 0:
            row_status = "not_taken"
        else:
            row_status = "submitted"
        if status_filter and status_filter != "all" and status_filter != row_status:
            continue

        rows.append(ExamResultRow(
            student_id=student_id, full_name=user.full_name, student_code=user.student_code, status=row_status,
            best=best, attempts_used=attempts_used,
            latest=ExamResultLatestOut(percentage=latest.percentage, score_points=latest.score_points, total_points=latest.total_points, passed=latest.passed, submitted_at=latest.submitted_at) if latest else None,
        ))
    return rows


def export_exam_results_xlsx(exam: Exam, rows: list[ExamResultRow]) -> bytes:
    from openpyxl import Workbook

    labels = {"submitted": "سلّم", "not_taken": "مبدأش", "locked": "مقفولة"}
    wb = Workbook()
    ws = wb.active
    ws.title = "Results"
    ws.append(["Student ID", "Full Name", "Status", "Best %", "Latest %", "Score", "Total", "Passed", "Attempts", "Submitted At"])
    for row in rows:
        ws.append([
            row.student_code or "", row.full_name, labels.get(row.status, row.status), row.best if row.best is not None else "",
            row.latest.percentage if row.latest else "", row.latest.score_points if row.latest else "", row.latest.total_points if row.latest else "",
            ("نعم" if row.latest.passed else "لا") if row.latest else "", row.attempts_used,
            row.latest.submitted_at.strftime("%Y-%m-%d %H:%M") if row.latest and row.latest.submitted_at else "",
        ])
    import io

    buf = io.BytesIO()
    save_workbook(wb, buf)
    return buf.getvalue()
