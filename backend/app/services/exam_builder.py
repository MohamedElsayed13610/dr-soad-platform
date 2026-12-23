"""Basics exam builder (SPEC §6.1, design Admin-Builder).

The teacher picks lessons with a percentage each (sum 100), the total and optionally a difficulty
split. Counts per lesson come from the largest-remainder method (same as the design's script).
Questions are drawn at random from the bank once — preferring ones this group has not had in another
exam — and **copied** into exam_questions, so attempts, autosave, timer and grading stay as they are
and every student gets the same questions. A drawn question can be swapped for another one of the
same lesson until students start.
"""

from __future__ import annotations

import random
from collections.abc import Sequence

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.models.bank import BankQuestion, BankQuestionType
from app.models.courses import Course, CourseStage, Lesson, Section
from app.models.exams import Difficulty, Exam, ExamChoice, ExamKind, ExamQuestion, QuestionType
from app.models.groups import StudentGroup
from app.models.identity import User
from app.schemas.exams import AdminExamDetail, BasicExamIn, BlueprintIn
from app.services.audit import record_audit
from app.services.exams import _assert_not_locked, exam_detail

DIFFICULTIES = ("easy", "medium", "hard")
_rng = random.SystemRandom()


def largest_remainder(total: int, weights: Sequence[int]) -> list[int]:
    """Splits `total` by `weights`; leftovers go to the largest fractions (ties: earlier first)."""
    weight_sum = sum(weights)
    if total <= 0 or weight_sum <= 0:
        return [0] * len(weights)
    raw = [total * w / weight_sum for w in weights]
    counts = [int(r) for r in raw]
    left = total - sum(counts)
    for _, i in sorted(((r - int(r), i) for i, r in enumerate(raw)), key=lambda x: -x[0])[:left]:
        counts[i] += 1
    return counts


def _lessons(db: Session, academy_id: int, course: Course, lesson_ids: list[int]) -> dict[int, str]:
    """Lesson titles; every lesson must be in a Basics course of the exam's track (the bank's lessons)."""
    rows = db.execute(
        select(Lesson.id, Lesson.title, Course.track, Course.stage)
        .join(Section, Section.id == Lesson.section_id)
        .join(Course, Course.id == Section.course_id)
        .where(Lesson.id.in_(lesson_ids), Course.academy_id == academy_id)
    ).all()
    found = {row[0]: row for row in rows}
    for lesson_id in lesson_ids:
        row = found.get(lesson_id)
        if row is None:
            raise NotFoundError(code="LESSON_NOT_FOUND", message="الدرس ده مش موجود")
        if row[3] != CourseStage.basics or row[2] != course.track:
            raise ValidationAppError(code="BUILDER_LESSON_INVALID", message=f"الدرس {row[1]} مش من دروس بيزكس {course.track.value.upper()}")
    return {lesson_id: found[lesson_id][1] for lesson_id in lesson_ids}


def _used_in_group(db: Session, group_id: int | None, exclude_exam_id: int | None) -> set[int]:
    """Bank questions this group already had in its other exams."""
    if not group_id:
        return set()
    stmt = (
        select(ExamQuestion.bank_question_id).join(Exam, Exam.id == ExamQuestion.exam_id)
        .where(Exam.group_id == group_id, ExamQuestion.bank_question_id.is_not(None))
    )
    if exclude_exam_id:
        stmt = stmt.where(Exam.id != exclude_exam_id)
    return set(db.scalars(stmt).all())


def _pool(db: Session, academy_id: int, lesson_ids: list[int]) -> dict[int, list[BankQuestion]]:
    # Multiple-choice only: numeric (grid-in) questions wait for P8.
    questions = db.scalars(
        select(BankQuestion)
        .where(
            BankQuestion.academy_id == academy_id, BankQuestion.lesson_id.in_(lesson_ids),
            BankQuestion.is_archived.is_(False), BankQuestion.question_type == BankQuestionType.mcq,
        )
        .options(selectinload(BankQuestion.choices))
    ).all()
    pool: dict[int, list[BankQuestion]] = {lesson_id: [] for lesson_id in lesson_ids}
    for q in questions:
        pool[q.lesson_id].append(q)  # type: ignore[index]
    return pool


def _fresh_first(candidates: list[BankQuestion], used: set[int]) -> list[BankQuestion]:
    fresh = [q for q in candidates if q.id not in used]
    seen = [q for q in candidates if q.id in used]
    _rng.shuffle(fresh)
    _rng.shuffle(seen)
    return fresh + seen


def _pick(candidates: list[BankQuestion], n: int, split: dict[str, int] | None, used: set[int]) -> list[BankQuestion]:
    ordered = _fresh_first(candidates, used)
    if not split:
        return ordered[:n]
    wanted = dict(zip(DIFFICULTIES, largest_remainder(n, [split[d] for d in DIFFICULTIES])))
    picked: list[BankQuestion] = []
    for difficulty in DIFFICULTIES:
        picked += [q for q in ordered if q.difficulty.value == difficulty][: wanted[difficulty]]
    # A lesson short of one difficulty is topped up from the others (fresh questions first).
    taken = {q.id for q in picked}
    picked += [q for q in ordered if q.id not in taken][: n - len(picked)]
    return picked


def _copy(bq: BankQuestion, exam_id: int, position: int, lesson_title: str) -> ExamQuestion:
    q = ExamQuestion(exam_id=exam_id, position=position, points=1)
    _fill(q, bq, lesson_title)
    q.choices = _choices(bq)
    return q


def _fill(q: ExamQuestion, bq: BankQuestion, lesson_title: str) -> None:
    q.question_type = QuestionType.image_mcq if bq.image_file_id else QuestionType.text_mcq
    q.prompt_text = bq.prompt_text
    q.image_file_id = bq.image_file_id
    q.bank_question_id = bq.id
    q.lesson_id = bq.lesson_id
    q.topic = (lesson_title or "General")[:120]  # older reports group by topic
    q.difficulty = Difficulty(bq.difficulty.value)
    q.explanation_text = bq.explanation_text
    q.explanation_image_file_id = bq.explanation_image_file_id


def _choices(bq: BankQuestion) -> list[ExamChoice]:
    ordered = sorted(bq.choices, key=lambda c: c.label.value)
    return [ExamChoice(label=c.label, text=c.text, position=i, is_correct=c.is_correct) for i, c in enumerate(ordered)]


def _choose(
    db: Session, academy_id: int, course: Course, blueprint: BlueprintIn, group_id: int | None, exclude_exam_id: int | None,
) -> list[tuple[BankQuestion, str]]:
    """Picks every question (and checks the bank has enough) before anything is written."""
    rows = [row for row in blueprint.lessons if row.percent > 0]
    titles = _lessons(db, academy_id, course, [row.lesson_id for row in rows])
    counts = largest_remainder(blueprint.total, [row.percent for row in rows])
    pool = _pool(db, academy_id, list(titles))
    short = [
        {"lesson_id": row.lesson_id, "title": titles[row.lesson_id], "needed": n, "available": len(pool[row.lesson_id])}
        for row, n in zip(rows, counts) if len(pool[row.lesson_id]) < n
    ]
    if short:
        names = "، ".join(f"{s['title']} ({s['available']} من {s['needed']})" for s in short)
        raise ValidationAppError(code="BUILDER_NOT_ENOUGH_QUESTIONS", message=f"البنك مفيهوش أسئلة كفاية: {names}", details={"lessons": short})
    used = _used_in_group(db, group_id, exclude_exam_id)
    split = blueprint.difficulty.model_dump() if blueprint.difficulty else None
    order = {d: i for i, d in enumerate(DIFFICULTIES)}
    # Lessons in the teacher's order; inside a lesson, easy → hard.
    return [
        (bq, titles[row.lesson_id])
        for row, n in zip(rows, counts)
        for bq in sorted(_pick(pool[row.lesson_id], n, split, used), key=lambda q: order[q.difficulty.value])
    ]


def _insert(db: Session, exam: Exam, picks: list[tuple[BankQuestion, str]]) -> None:
    for position, (bq, title) in enumerate(picks, start=1):
        db.add(_copy(bq, exam.id, position, title))


def _course_and_group(db: Session, academy_id: int, course_id: int, group_id: int | None) -> Course:
    course = db.scalar(select(Course).where(Course.id == course_id, Course.academy_id == academy_id))
    if not course:
        raise NotFoundError(code="COURSE_NOT_FOUND", message="المرحلة دي مش موجودة")
    if group_id and not db.scalar(select(StudentGroup.id).where(StudentGroup.id == group_id, StudentGroup.academy_id == academy_id)):
        raise NotFoundError(code="GROUP_NOT_FOUND", message="الجروب ده مش موجود")
    return course


def create_basic_exam(db: Session, academy_id: int, payload: BasicExamIn, actor: User, request: Request | None) -> AdminExamDetail:
    course = _course_and_group(db, academy_id, payload.course_id, payload.group_id)
    picks = _choose(db, academy_id, course, payload.blueprint, payload.group_id, None)
    exam = Exam(
        academy_id=academy_id, kind=ExamKind.basic, title=payload.title.strip(), course_id=course.id, group_id=payload.group_id,
        duration_minutes=payload.duration_minutes, blueprint=payload.blueprint.model_dump(), is_published=False, created_by=actor.id,
    )
    db.add(exam)
    db.flush()
    _insert(db, exam, picks)
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.build", entity_type="exam", entity_id=str(exam.id),
                 summary={"title": exam.title, "total": payload.blueprint.total}, request=request)
    db.commit()
    return exam_detail(db, exam)


def _assert_basic(exam: Exam) -> None:
    if exam.kind != ExamKind.basic or exam.blueprint is None:
        raise ConflictError(code="BUILDER_NOT_BASIC", message="الامتحان ده مش معمول من البنك")


def redraw(db: Session, academy_id: int, exam: Exam, blueprint: BlueprintIn, actor: User, request: Request | None) -> AdminExamDetail:
    """Back to step 1: new percentages → all questions drawn again (only before students start)."""
    _assert_basic(exam)
    _assert_not_locked(db, exam, "تغيير الأسئلة")
    course = db.get(Course, exam.course_id)
    picks = _choose(db, academy_id, course, blueprint, exam.group_id, exam.id)  # type: ignore[arg-type]
    for q in list(exam.questions):
        db.delete(q)
    db.flush()
    exam.blueprint = blueprint.model_dump()
    _insert(db, exam, picks)
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.redraw", entity_type="exam", entity_id=str(exam.id),
                 summary={"total": blueprint.total}, request=request)
    db.commit()
    return exam_detail(db, exam)


def replace_question(db: Session, academy_id: int, exam: Exam, question: ExamQuestion, actor: User, request: Request | None) -> AdminExamDetail:
    """Preview step: swap one question for another of the same lesson (same difficulty if there is one)."""
    _assert_basic(exam)
    _assert_not_locked(db, exam, "تبديل الأسئلة")
    if question.exam_id != exam.id:
        raise NotFoundError(code="QUESTION_NOT_FOUND", message="السؤال ده مش موجود")
    if question.lesson_id is None:
        raise ConflictError(code="BUILDER_NO_REPLACEMENT", message="السؤال ده مش من البنك")
    in_exam = {q.bank_question_id for q in exam.questions if q.bank_question_id}
    candidates = [q for q in _pool(db, academy_id, [question.lesson_id])[question.lesson_id] if q.id not in in_exam]
    if not candidates:
        raise ConflictError(code="BUILDER_NO_REPLACEMENT", message="مفيش سؤال تاني في الدرس ده في البنك")
    ordered = _fresh_first(candidates, _used_in_group(db, exam.group_id, exam.id))
    same = [q for q in ordered if q.difficulty == question.difficulty]
    bq = (same or ordered)[0]
    old = question.bank_question_id
    title = question.topic
    question.choices.clear()
    db.flush()
    _fill(question, bq, title)
    question.choices = _choices(bq)
    record_audit(db, academy_id=academy_id, actor=actor, action="exam.question_replace", entity_type="exam", entity_id=str(exam.id),
                 summary={"question_id": question.id, "from": old, "to": bq.id}, request=request)
    db.commit()
    return exam_detail(db, exam)
