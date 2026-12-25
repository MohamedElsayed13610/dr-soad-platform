"""Student exam runner (ARCHITECTURE.md §4.4, §5.2). Every write path re-checks eligibility,
attempt ownership, and attempt status server-side — the frontend's countdown/UI state is never
trusted (spec: "the backend deadline must remain authoritative").
"""

from __future__ import annotations

from datetime import timedelta

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.errors import ConflictError, LockedError, NotFoundError
from app.core.time import utcnow
from app.models.academy import AcademySettings
from app.models.courses import Course
from app.models.exams import (
    AttemptEventType,
    AttemptStatus,
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamAttemptEvent,
    ExamChoice,
    ExamKind,
    ExamQuestion,
    SubmitSource,
)
from app.models.groups import StudentGroup
from app.models.identity import User, UserRole
from app.services import points as points_svc
from app.services import files as files_svc
from app.services import mistakes_track
from app.services.access import StudentAccess, course_titles_for, load_student_access
from app.services.audit import record_audit
from app.schemas.student_exams import (
    AnswerIn,
    AttemptChoiceOut,
    AttemptEventOut,
    AttemptPayload,
    AttemptQuestionOut,
    ExamPreStartOut,
    LatestResult,
    Result,
    StudentExamCard,
)
from app.services.exam_scope import scored

VIOLATION_DEBOUNCE_SECONDS = 3
QUESTION_IMAGE_SIGN_SECONDS = 900  # floor: 15 minutes (spec §4.4)
# Question image URLs must outlive the attempt itself (expires_at + submit grace), plus
# this margin, or images go blank partway through any exam longer than the floor above.
QUESTION_IMAGE_SIGN_MARGIN = timedelta(minutes=5)
# S3 SigV4 (and Cloudflare R2) presigned URLs can't be valid for more than 7 days.
QUESTION_IMAGE_SIGN_MAX_SECONDS = 7 * 24 * 3600

_TERMINAL_NON_SUPERSEDED = (AttemptStatus.submitted, AttemptStatus.expired)
_OPEN_STATUSES = (AttemptStatus.granted, AttemptStatus.in_progress, AttemptStatus.locked)


# ------------------------------------------------------------------------------- eligibility ----

def _eligible(user: User, exam: Exam, access: StudentAccess) -> bool:
    """Pure check against already-loaded access facts -- no queries, so listing N exams costs the
    same as listing one."""
    if not exam.is_published or not access.subscription_ok:
        return False
    if exam.kind == ExamKind.practice:
        # SPEC §7: her own review quiz, open to her only (still behind the subscription check).
        return exam.owner_user_id == user.id
    if exam.course_id not in access.course_ids:
        return False
    if exam.group_id:
        # Same rule as live_sessions.audience_ids(course, group) -- the course roster (an active
        # student with a profile, a live grant and an allowed subscription) narrowed to the group's
        # members -- evaluated for this one student instead of building the whole roster.
        return (
            access.profile is not None and user.is_active and user.role == UserRole.student
            and exam.group_id in access.group_ids
        )
    return True


def _is_eligible(db: Session, user: User, exam: Exam) -> bool:
    return _eligible(user, exam, load_student_access(db, user))


def _settings(db: Session, academy_id: int) -> AcademySettings:
    row = db.get(AcademySettings, academy_id)
    if not row:
        raise NotFoundError(code="SETTINGS_NOT_FOUND", message="إعدادات المنصة مش موجودة")
    return row


# -------------------------------------------------------------------------------- card/state ----

def _student_status(now, exam: Exam, open_status: str | None, attempts_used: int) -> str:
    """Precedence, most specific first. ARCHITECTURE.md doesn't give an exact decision table for
    the *card* status (only for the admin exam-list `state`), so this follows the vocabulary the
    product brief gave (upcoming/available/in_progress/submitted/expired/completed) with the
    most literal reading: an open attempt always wins; otherwise a closed window with no attempt
    is "expired", exhausting max_attempts is "completed", and having submitted at least once while
    the window is still open and attempts remain is "submitted" (can still retry)."""
    if open_status == "locked":
        return "locked"  # foundation rule 1.3.8: why, and no «كمّل»; submitted by the job when time ends
    if open_status:
        return "in_progress"
    window_closed = bool(exam.ends_at and now > exam.ends_at)
    if attempts_used == 0:
        if exam.starts_at and now < exam.starts_at:
            return "upcoming"
        return "expired" if window_closed else "available"
    if attempts_used >= exam.max_attempts:
        return "completed"
    return "expired" if window_closed else "submitted"


VIOLATIONS_LOCK_REASON = "تجاوز الحد المسموح من المخالفات"


def _lock_reason_text(stored: str | None) -> str:
    """Why her attempt is locked, in the student's words (foundation rule 1.3.8)."""
    if not stored or stored == VIOLATIONS_LOCK_REASON:
        return "اتقفل عشان خرجت من صفحة الامتحان أكتر من المسموح"
    return stored


def _attempts_used(db: Session, exam_id: int, user_id: int) -> int:
    return db.scalar(
        select(func.count()).where(ExamAttempt.exam_id == exam_id, ExamAttempt.user_id == user_id, ExamAttempt.status.in_(_TERMINAL_NON_SUPERSEDED))
        .select_from(ExamAttempt)
    ) or 0


def _cards(
    db: Session, user: User, exams: list[Exam], course_titles: dict[int, str], group_names: dict[int, str],
    review_course_ids: frozenset[int] = frozenset(),
) -> list[StudentExamCard]:
    """Cards for many exams with a fixed number of queries: attempts and questions are aggregated
    per exam with GROUP BY (plus one DISTINCT ON for each exam's latest finished attempt) instead
    of five queries per exam."""
    if not exams:
        return []
    exam_ids = [e.id for e in exams]
    mine = (ExamAttempt.user_id == user.id, ExamAttempt.exam_id.in_(exam_ids))
    finished = ExamAttempt.status.in_(_TERMINAL_NON_SUPERSEDED)

    open_rows = db.execute(select(ExamAttempt.exam_id, ExamAttempt.status, ExamAttempt.lock_reason).where(*mine, ExamAttempt.status.in_(_OPEN_STATUSES))).all()
    open_status = {exam_id: status for exam_id, status, _ in open_rows}
    lock_reasons = {exam_id: reason for exam_id, status, reason in open_rows if status == AttemptStatus.locked}
    used_and_best = {
        exam_id: (used, best) for exam_id, used, best in db.execute(
            select(ExamAttempt.exam_id, func.count(), func.max(ExamAttempt.percentage)).where(*mine, finished).group_by(ExamAttempt.exam_id)
        ).all()
    }
    latest = {
        a.exam_id: a for a in db.scalars(
            select(ExamAttempt).where(*mine, finished)
            .order_by(ExamAttempt.exam_id, ExamAttempt.created_at.desc(), ExamAttempt.id.desc()).distinct(ExamAttempt.exam_id)
        ).all()
    }
    question_stats = {
        exam_id: (count, total) for exam_id, count, total in db.execute(
            select(ExamQuestion.exam_id, func.count(), func.coalesce(func.sum(ExamQuestion.points), 0))
            .where(ExamQuestion.exam_id.in_(exam_ids)).group_by(ExamQuestion.exam_id)
        ).all()
    }

    now = utcnow()
    cards: list[StudentExamCard] = []
    for exam in exams:
        status = open_status.get(exam.id)
        attempts_used, best = used_and_best.get(exam.id, (0, None))
        last = latest.get(exam.id)
        question_count, total_points = question_stats.get(exam.id, (0, 0))
        cards.append(StudentExamCard(
            id=exam.id, title=exam.title, kind=exam.kind.value, course_title=course_titles.get(exam.course_id, ""),
            group_name=group_names.get(exam.group_id) if exam.group_id else None,
            review=exam.course_id in review_course_ids,
            status=_student_status(now, exam, status.value if status else None, attempts_used),
            duration=exam.duration_minutes, question_count=question_count, total_points=int(total_points),
            passing_score=exam.passing_score, max_attempts=exam.max_attempts, attempts_used=attempts_used,
            best_score=best,
            latest=LatestResult(attempt_id=last.id, percentage=last.percentage, score_points=last.score_points, total_points=last.total_points, submitted_at=last.submitted_at, passed=last.passed) if last else None,
            open_attempt_status=status.value if status else None,
            lock_reason=_lock_reason_text(lock_reasons[exam.id]) if exam.id in lock_reasons else None,
            starts_at=exam.starts_at, ends_at=exam.ends_at,
        ))
    return cards


def eligible_exams(db: Session, academy_id: int, user: User, access: StudentAccess) -> list[Exam]:
    """Published, scored exams this student may open (one query). Practice quizzes are opened from
    «أخطائي», never listed."""
    exams = db.scalars(select(Exam).where(Exam.academy_id == academy_id, Exam.is_published.is_(True), scored())).all()
    return [e for e in exams if _eligible(user, e, access)]


def list_my_exams(
    db: Session, academy_id: int, user: User, access: StudentAccess | None = None, known_titles: dict[int, str] | None = None,
) -> list[StudentExamCard]:
    access = access or load_student_access(db, user)
    eligible = eligible_exams(db, academy_id, user, access)
    if not eligible:
        return []
    course_titles = course_titles_for(db, {e.course_id for e in eligible}, known_titles)
    group_ids = {e.group_id for e in eligible if e.group_id}
    group_names = dict(db.execute(select(StudentGroup.id, StudentGroup.name).where(StudentGroup.id.in_(group_ids))).all()) if group_ids else {}
    return _cards(db, user, eligible, course_titles, group_names, access.review_course_ids)


def get_pre_start(db: Session, academy_id: int, user: User, exam_id: int) -> ExamPreStartOut:
    exam = db.scalar(select(Exam).where(Exam.id == exam_id, Exam.academy_id == academy_id))
    access = load_student_access(db, user)
    if not exam or not _eligible(user, exam, access):
        raise NotFoundError(code="EXAM_NOT_FOUND", message="الامتحان ده مش موجود أو مش متاح ليك")
    course = db.get(Course, exam.course_id)
    group = db.get(StudentGroup, exam.group_id) if exam.group_id else None
    card = _cards(
        db, user, [exam], {exam.course_id: course.title} if course else {}, {group.id: group.name} if group else {},
        access.review_course_ids,
    )[0]
    return ExamPreStartOut(**card.model_dump(), description=exam.description)


# ------------------------------------------------------------------------------ attempt payload ----

def _closed_payload(db: Session, attempt: ExamAttempt) -> AttemptPayload:
    """An attempt that isn't running shows no questions and signs no images: a granted attempt
    hasn't started its clock yet, and a finished one must not be re-read (SECURITY.md A3)."""
    settings_row = db.get(AcademySettings, db.scalar(select(Exam.academy_id).where(Exam.id == attempt.exam_id)))
    return AttemptPayload(
        attempt_id=attempt.id, status=attempt.status.value, expires_at=attempt.expires_at, server_now=utcnow(),
        violation_count=attempt.violation_count, violation_limit=settings_row.violation_limit if settings_row else 2,
        questions=[], saved_answers={}, last_client_seq=0,
    )


def _attempt_payload(db: Session, attempt: ExamAttempt) -> AttemptPayload:
    if attempt.status != AttemptStatus.in_progress:
        return _closed_payload(db, attempt)
    exam = db.scalar(
        select(Exam).where(Exam.id == attempt.exam_id)
        .options(selectinload(Exam.questions).selectinload(ExamQuestion.choices), joinedload(Exam.course))
    )
    questions = sorted(exam.questions, key=lambda q: q.position)
    answer_rows = db.scalars(select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id)).all()
    answers = {a.question_id: a.choice_id for a in answer_rows}
    last_client_seq = max((a.client_seq for a in answer_rows), default=0)
    settings_row = db.get(AcademySettings, exam.academy_id)
    violation_limit = settings_row.violation_limit if settings_row else 2
    grace_seconds = settings_row.exam_submit_grace_seconds if settings_row else 0
    # Every question image signed from one query for all their file rows, instead of one db.get()
    # per image.
    sheet_id = settings_row.reference_sheet_file_id if settings_row else None
    image_urls = files_svc.signed_urls(
        db, [q.image_file_id for q in questions] + [sheet_id], expires_in=_image_sign_seconds(attempt, grace_seconds),
    )

    out_questions = []
    for q in questions:
        out_questions.append(AttemptQuestionOut(
            id=q.id, position=q.position, type=q.question_type.value, prompt_text=q.prompt_text or None,
            image_url=image_urls.get(q.image_file_id) if q.image_file_id else None,
            topic=q.topic, difficulty=q.difficulty.value, points=q.points,
            # Never include is_correct or which choice is correct — choices carry only id/label/text.
            choices=[AttemptChoiceOut(id=c.id, label=c.label.value, text=c.text or None) for c in sorted(q.choices, key=lambda c: c.label.value)],
        ))

    return AttemptPayload(
        attempt_id=attempt.id, status=attempt.status.value, expires_at=attempt.expires_at, server_now=utcnow(),
        violation_count=attempt.violation_count, violation_limit=violation_limit, questions=out_questions,
        saved_answers=answers, last_client_seq=last_client_seq,
        exam_title=exam.title, exam_kind=exam.kind.value, course_stage=exam.course.stage.value if exam.course else None,
        reference_sheet_url=image_urls.get(sheet_id) if sheet_id else None,
    )


def _image_sign_seconds(attempt: ExamAttempt, grace_seconds: int) -> int:
    """Seconds until expires_at + submit grace + margin: the last moment the attempt can still be
    written to, plus headroom. Never below the old 15-minute floor (e.g. for an already-closed
    attempt) and never above what a presigned URL allows."""
    if attempt.expires_at is None:
        return QUESTION_IMAGE_SIGN_SECONDS
    deadline = attempt.expires_at + timedelta(seconds=grace_seconds) + QUESTION_IMAGE_SIGN_MARGIN
    remaining = int((deadline - utcnow()).total_seconds())
    return max(QUESTION_IMAGE_SIGN_SECONDS, min(remaining, QUESTION_IMAGE_SIGN_MAX_SECONDS))


# ---------------------------------------------------------------------------- start / resume ----

def start_or_resume(db: Session, academy_id: int, user: User, exam_id: int, request: Request | None) -> AttemptPayload:
    exam = db.scalar(select(Exam).where(Exam.id == exam_id, Exam.academy_id == academy_id))
    if not exam or not _is_eligible(db, user, exam):
        raise NotFoundError(code="EXAM_NOT_FOUND", message="الامتحان ده مش موجود أو مش متاح ليك")

    # Row-lock any existing open attempt for this (exam, user) so two concurrent start requests
    # (double-click, two tabs) serialize instead of racing to insert two attempts.
    existing = db.scalar(
        select(ExamAttempt).where(ExamAttempt.exam_id == exam.id, ExamAttempt.user_id == user.id, ExamAttempt.status.in_(_OPEN_STATUSES)).with_for_update()
    )
    # A new start on an exam whose questions are pictures, while file storage isn't configured,
    # would run the clock on blank questions: say why instead. An attempt already running resumes.
    starting = existing is None or existing.status == AttemptStatus.granted
    if starting and any(q.image_file_id for q in exam.questions) and not files_svc.storage_ready():
        raise files_svc.storage_unavailable("صور أسئلة الامتحان ده مش متاحة دلوقتي، فمينفعش تبدأه. جرّب تاني بعد شوية")
    if existing:
        if existing.status == AttemptStatus.granted:
            existing.status = AttemptStatus.in_progress
            existing.started_at = utcnow()
            # An admin-granted attempt bypasses the exam window (ARCHITECTURE.md §4.4) -- the
            # whole point of granting one is to let the student in after starts_at/ends_at would
            # otherwise block them. Any extra_minutes the admin attached at grant time (Phase 7
            # new-attempt action) is added on top of the exam's normal duration.
            existing.expires_at = _compute_expiry(exam, existing.started_at, bypass_window=True)
            if existing.extra_minutes:
                existing.expires_at += timedelta(minutes=existing.extra_minutes)
            db.add(ExamAttemptEvent(attempt_id=existing.id, event_type=AttemptEventType.started, actor_id=user.id))
            db.commit()
        return _attempt_payload(db, existing)

    now = utcnow()
    if exam.starts_at and now < exam.starts_at:
        raise ConflictError(code="EXAM_NOT_OPEN", message="لم يبدأ وقت الامتحان بعد")
    if exam.ends_at and now > exam.ends_at:
        raise ConflictError(code="EXAM_WINDOW_CLOSED", message="انتهى الوقت المسموح لبدء هذا الامتحان")
    if _attempts_used(db, exam.id, user.id) >= exam.max_attempts:
        raise ConflictError(code="ATTEMPTS_EXHAUSTED", message="استنفذت عدد المحاولات المسموحة لهذا الامتحان")
    if not exam.questions:
        raise ConflictError(code="EXAM_NOT_READY", message="لسه مفيش أسئلة في الامتحان ده")

    attempt_no = _attempts_used(db, exam.id, user.id) + 1
    started_at = now
    attempt = ExamAttempt(
        exam_id=exam.id, user_id=user.id, attempt_no=attempt_no, status=AttemptStatus.in_progress,
        started_at=started_at, expires_at=_compute_expiry(exam, started_at),
    )
    db.add(attempt)
    try:
        db.commit()
    except IntegrityError:
        # Lost a race against a concurrent request under the DB's partial unique index
        # (exam_id, user_id) WHERE status IN (...) — fall back to resuming whatever won.
        db.rollback()
        existing = db.scalar(select(ExamAttempt).where(ExamAttempt.exam_id == exam.id, ExamAttempt.user_id == user.id, ExamAttempt.status.in_(_OPEN_STATUSES)))
        if not existing:
            raise
        return _attempt_payload(db, existing)

    db.add(ExamAttemptEvent(attempt_id=attempt.id, event_type=AttemptEventType.started, actor_id=user.id))
    record_audit(db, academy_id=academy_id, actor=user, action="exam.attempt.start", entity_type="exam_attempt", entity_id=str(attempt.id), summary={"exam_id": exam.id}, request=request)
    db.commit()
    return _attempt_payload(db, attempt)


def _compute_expiry(exam: Exam, started_at, bypass_window: bool = False):
    natural_end = started_at + timedelta(minutes=exam.duration_minutes)
    if exam.ends_at and not bypass_window:
        return min(natural_end, exam.ends_at)
    return natural_end


def get_attempt_or_404(db: Session, user: User, attempt_id: int) -> ExamAttempt:
    attempt = db.get(ExamAttempt, attempt_id)
    if not attempt or attempt.user_id != user.id:
        # Same 404 whether the attempt doesn't exist or belongs to someone else -- never confirm
        # another student's attempt id exists (spec: "students must never access another
        # student's attempt").
        raise NotFoundError(code="ATTEMPT_NOT_FOUND", message="المحاولة دي مش موجودة")
    return attempt


def get_attempt_payload(db: Session, user: User, attempt_id: int) -> AttemptPayload:
    attempt = get_attempt_or_404(db, user, attempt_id)
    return _attempt_payload(db, attempt)


# -------------------------------------------------------------------------------- writability ----

def _grace(db: Session, academy_id: int) -> timedelta:
    return timedelta(seconds=_settings(db, academy_id).exam_submit_grace_seconds)


def _assert_writable(db: Session, academy_id: int, attempt: ExamAttempt) -> None:
    if attempt.status == AttemptStatus.locked:
        raise LockedError()
    if attempt.status != AttemptStatus.in_progress:
        raise ConflictError(code="ATTEMPT_NOT_ACTIVE", message="هذه المحاولة غير نشطة")
    if utcnow() > attempt.expires_at + _grace(db, academy_id):
        raise ConflictError(code="ATTEMPT_EXPIRED", message="انتهى وقت هذه المحاولة")


# ------------------------------------------------------------------------------------ autosave ----

def _apply_answers(db: Session, attempt: ExamAttempt, client_seq: int, answers: list[AnswerIn]) -> bool:
    """Returns True if applied, False if this batch was stale and ignored (§4.4: "a save older
    than the stored one is ignored, so a slow network can't overwrite newer answers").

    Constant query count whatever the batch size: one MAX(client_seq), one query for the exam's
    whole question -> choice map, and one INSERT ... ON CONFLICT upsert for every valid answer."""
    current_max = db.scalar(select(func.max(ExamAnswer.client_seq)).where(ExamAnswer.attempt_id == attempt.id)) or 0
    if client_seq <= current_max and current_max > 0:
        return False

    # Outer join: a question with no choices still accepts a cleared (null) answer.
    valid_choice_ids: dict[int, set[int]] = {}
    for question_id, choice_id in db.execute(
        select(ExamQuestion.id, ExamChoice.id)
        .outerjoin(ExamChoice, ExamChoice.question_id == ExamQuestion.id)
        .where(ExamQuestion.exam_id == attempt.exam_id)
    ):
        choices = valid_choice_ids.setdefault(question_id, set())
        if choice_id is not None:
            choices.add(choice_id)

    # Keyed by question: if a batch repeats a question the last entry wins, as it did before --
    # and ON CONFLICT DO UPDATE can't touch the same row twice in one statement anyway.
    rows: dict[int, int | None] = {}
    for answer in answers:
        if answer.question_id not in valid_choice_ids:
            continue
        if answer.choice_id is not None and answer.choice_id not in valid_choice_ids[answer.question_id]:
            continue
        rows[answer.question_id] = answer.choice_id
    if not rows:
        return True

    table = ExamAnswer.__table__
    stmt = pg_insert(table).values([
        {"attempt_id": attempt.id, "question_id": question_id, "choice_id": choice_id,
         "client_seq": client_seq, "is_correct": False, "awarded_points": 0}
        for question_id, choice_id in rows.items()
    ])
    db.execute(stmt.on_conflict_do_update(
        index_elements=[table.c.attempt_id, table.c.question_id],
        set_={"choice_id": stmt.excluded.choice_id, "client_seq": stmt.excluded.client_seq, "answered_at": func.now()},
    ))
    _forget_loaded_answers(db, attempt)
    return True


def _forget_loaded_answers(db: Session, attempt: ExamAttempt) -> None:
    """The upsert above bypasses the ORM, so any of this attempt's ExamAnswer rows (or its
    `answers` collection) already loaded into this session are now stale -- expire them so the
    next read (e.g. grade_attempt right after submit's upsert) goes back to the database."""
    for obj in list(db.identity_map.values()):
        if isinstance(obj, ExamAnswer) and sa_inspect(obj).dict.get("attempt_id") == attempt.id:
            db.expire(obj)
    if "answers" in sa_inspect(attempt).dict:
        db.expire(attempt, ["answers"])


def autosave(db: Session, academy_id: int, user: User, attempt_id: int, client_seq: int, answers: list[AnswerIn]):
    attempt = get_attempt_or_404(db, user, attempt_id)
    _assert_writable(db, academy_id, attempt)
    saved = _apply_answers(db, attempt, client_seq, answers)
    db.commit()
    return saved, utcnow(), attempt.expires_at


# ------------------------------------------------------------------------------------- events ----

def record_event(db: Session, academy_id: int, user: User, attempt_id: int, event_type: str, was_offline: bool, request: Request | None) -> AttemptEventOut:
    attempt = get_attempt_or_404(db, user, attempt_id)
    if attempt.status not in (AttemptStatus.in_progress, AttemptStatus.locked):
        # Terminal attempt (submitted/expired) -- nothing to lock/count, just report current state.
        return AttemptEventOut(violation_count=attempt.violation_count, locked=attempt.status == AttemptStatus.locked)

    if attempt.status == AttemptStatus.locked:
        return AttemptEventOut(violation_count=attempt.violation_count, locked=True, message="المحاولة مقفلة")

    if was_offline:
        return AttemptEventOut(violation_count=attempt.violation_count, locked=False)

    if db.scalar(select(Exam.kind).where(Exam.id == attempt.exam_id)) == ExamKind.practice:
        # Her own review quiz (SPEC §7): nothing to guard, so leaving the tab is not counted.
        return AttemptEventOut(violation_count=attempt.violation_count, locked=False)

    now = utcnow()
    if attempt.last_violation_at and (now - attempt.last_violation_at) < timedelta(seconds=VIOLATION_DEBOUNCE_SECONDS):
        return AttemptEventOut(violation_count=attempt.violation_count, locked=False)

    settings_row = _settings(db, academy_id)
    attempt.violation_count += 1
    attempt.last_violation_at = now
    db.add(ExamAttemptEvent(attempt_id=attempt.id, event_type=AttemptEventType.violation, detail=event_type, actor_id=user.id))

    locked_now = False
    message = None
    if attempt.violation_count >= settings_row.violation_limit:
        attempt.status = AttemptStatus.locked
        attempt.locked_at = now
        attempt.lock_reason = VIOLATIONS_LOCK_REASON
        db.add(ExamAttemptEvent(attempt_id=attempt.id, event_type=AttemptEventType.locked, actor_id=user.id))
        locked_now = True
        message = "المحاولة اتقفلت عشان خرجت من الامتحان أكتر من المسموح — كلّم الدكتورة"
        record_audit(db, academy_id=academy_id, actor=user, action="exam.attempt.locked", entity_type="exam_attempt", entity_id=str(attempt.id), summary={"violation_count": attempt.violation_count}, request=request)

    db.commit()
    return AttemptEventOut(violation_count=attempt.violation_count, locked=locked_now, message=message)


# ----------------------------------------------------------------------------------- grading ----

def grade_attempt(db: Session, attempt: ExamAttempt) -> None:
    exam = db.scalar(select(Exam).where(Exam.id == attempt.exam_id).options(selectinload(Exam.questions).selectinload(ExamQuestion.choices)))
    answers = {a.question_id: a for a in db.scalars(select(ExamAnswer).where(ExamAnswer.attempt_id == attempt.id)).all()}

    total_points = 0
    score_points = 0
    graded: list[mistakes_track.Graded] = []
    for question in exam.questions:
        total_points += question.points
        correct = next((c for c in question.choices if c.is_correct), None)
        answer = answers.get(question.id)
        is_correct = bool(answer and correct and answer.choice_id == correct.id)
        awarded = question.points if is_correct else 0
        if answer:
            answer.is_correct = is_correct
            answer.awarded_points = awarded
        score_points += awarded
        picked = next((c for c in question.choices if answer and c.id == answer.choice_id), None)
        graded.append((question, picked.label.value if picked else None, is_correct))
    mistakes_track.after_grading(db, attempt, exam, graded)

    attempt.score_points = score_points
    attempt.total_points = total_points
    attempt.percentage = round(score_points / total_points * 100) if total_points else 0
    attempt.passed = attempt.percentage >= exam.passing_score


def _to_result(attempt: ExamAttempt, exam_title: str) -> Result:
    return Result(
        attempt_id=attempt.id, exam_title=exam_title, score_points=attempt.score_points, total_points=attempt.total_points,
        percentage=attempt.percentage, passed=attempt.passed, submitted_at=attempt.submitted_at,
    )


def submit(db: Session, academy_id: int, user: User, attempt_id: int, client_seq: int, answers: list[AnswerIn], request: Request | None) -> Result:
    attempt = get_attempt_or_404(db, user, attempt_id)
    exam = db.get(Exam, attempt.exam_id)

    if attempt.status in (AttemptStatus.submitted, AttemptStatus.expired):
        # Idempotent replay -- same result, no re-grading.
        return _to_result(attempt, exam.title)
    if attempt.status == AttemptStatus.locked:
        raise LockedError(message="لا يمكن تسليم محاولة مقفلة")
    if attempt.status not in (AttemptStatus.in_progress, AttemptStatus.granted):
        raise ConflictError(code="ATTEMPT_NOT_ACTIVE", message="هذه المحاولة غير نشطة")

    if utcnow() > attempt.expires_at + _grace(db, academy_id):
        raise ConflictError(code="ATTEMPT_EXPIRED", message="وقت المحاولة خلص — هتتصحح لوحدها")

    _apply_answers(db, attempt, client_seq, answers)
    # The session runs with autoflush=False (app/db/session.py) -- without an explicit flush here,
    # grade_attempt()'s own fresh SELECT of ExamAnswer would miss the rows _apply_answers() just
    # added, so this exact final batch (answered and submitted in the same request, with no prior
    # autosave) would silently score as blank.
    db.flush()
    grade_attempt(db, attempt)
    attempt.status = AttemptStatus.submitted
    attempt.submitted_at = utcnow()
    attempt.submit_source = SubmitSource.student
    db.flush()
    points_svc.exam_finished(db, attempt, exam)  # R3: the first finished attempt only
    db.add(ExamAttemptEvent(attempt_id=attempt.id, event_type=AttemptEventType.submitted, actor_id=user.id))
    record_audit(db, academy_id=academy_id, actor=user, action="exam.attempt.submit", entity_type="exam_attempt", entity_id=str(attempt.id), summary={"percentage": attempt.percentage, "passed": attempt.passed}, request=request)
    db.commit()
    return _to_result(attempt, exam.title)
