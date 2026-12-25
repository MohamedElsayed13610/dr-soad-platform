"""Per-group points (docs/dr-soad/SPEC.md §4, §16 D10). Points are earned automatically
(services/points.py: live sessions, first lesson watch, first exam attempt) and the teacher can still
change them by hand here; both go through services.points, which keeps an event for every change.

- A student is in one group at a time (unique membership per student). Putting a student in a group
  moves them out of their old group, and their points row moves with them.
- Leaderboard trend: before the first points edit of a week, the group's standings are saved as
  that week's snapshot. A student's trend is their snapshot rank minus their current rank
  (+ = moved up); a student who joined after the snapshot has no trend ("new"); with no edit yet
  this week every trend is 0. Weeks start on Saturday, Cairo time.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import Request
from sqlalchemy import and_, delete, distinct, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.stickers import STICKER_NAMES, thresholds_or_default
from app.core.time import to_cairo, utcnow
from app.models.courses import Course, CourseStage, CourseTrack, Lesson, LessonWatch, Section
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupMembership, GroupPoints, GroupPointsSnapshot, PointEvent, StudentGroup
from app.models.identity import User
from app.schemas.dashboard import LeaderboardRow, NextStickerOut, PointsCardOut, StickerOut
from app.services.audit import record_audit
from app.services.exam_scope import mocks_for_group, scored
from app.services.lesson_scope import watched

_SATURDAY = 5  # date.weekday(): Monday = 0
_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


def week_start(today: date | None = None) -> date:
    today = today or to_cairo(utcnow()).date()
    return today - timedelta(days=(today.weekday() - _SATURDAY) % 7)


@dataclass
class Standing:
    rank: int
    student_id: int
    full_name: str
    student_code: str | None
    points: int
    score_percent: float | None
    trend: int | None


def _ranked(rows: list[tuple[int, str, str | None, int]]) -> list[tuple[int, int, str, str | None, int]]:
    """(rank, id, name, code, points), highest points first; ties share a rank (1, 2, 2, 4)."""
    ordered = sorted(rows, key=lambda r: (-r[3], r[1], r[0]))
    out, rank = [], 0
    for i, (uid, name, code, points) in enumerate(ordered):
        if i == 0 or points != ordered[i - 1][3]:
            rank = i + 1
        out.append((rank, uid, name, code, points))
    return out


def _member_points(db: Session, group_id: int) -> list[tuple[int, str, str | None, int]]:
    return [
        (uid, name, code, int(points))
        for uid, name, code, points in db.execute(
            select(User.id, User.full_name, User.student_code, func.coalesce(GroupPoints.points, 0))
            .join(GroupMembership, GroupMembership.user_id == User.id)
            .outerjoin(GroupPoints, and_(GroupPoints.group_id == GroupMembership.group_id, GroupPoints.user_id == User.id))
            .where(GroupMembership.group_id == group_id)
        ).all()
    ]


def group_standings(db: Session, group: StudentGroup, *, with_scores: bool = True) -> list[Standing]:
    ranked = _ranked(_member_points(db, group.id))
    snapshot = dict(db.execute(
        select(GroupPointsSnapshot.user_id, GroupPointsSnapshot.rank)
        .where(GroupPointsSnapshot.group_id == group.id, GroupPointsSnapshot.week_start == week_start())
    ).all())
    scores: dict[int, float] = {}
    if with_scores and group.course_id and ranked:
        scores = {
            uid: round(float(avg), 1)
            for uid, avg in db.execute(
                select(ExamAttempt.user_id, func.avg(ExamAttempt.percentage))
                .join(Exam, Exam.id == ExamAttempt.exam_id)
                .where(
                    Exam.course_id == group.course_id, scored(), ExamAttempt.status.in_(_FINISHED),
                    ExamAttempt.user_id.in_([r[1] for r in ranked]), ExamAttempt.percentage.isnot(None),
                )
                .group_by(ExamAttempt.user_id)
            ).all()
        }
    return [
        Standing(
            rank=rank, student_id=uid, full_name=name, student_code=code, points=points,
            score_percent=scores.get(uid),
            trend=(snapshot[uid] - rank) if uid in snapshot else (0 if not snapshot else None),
        )
        for rank, uid, name, code, points in ranked
    ]


def ensure_week_snapshot(db: Session, group_id: int) -> None:
    """Save the group's standings as this week's starting point, once per week (before a change)."""
    start = week_start()
    if db.scalar(select(GroupPointsSnapshot.id).where(GroupPointsSnapshot.group_id == group_id, GroupPointsSnapshot.week_start == start).limit(1)):
        return
    rows = [
        {"group_id": group_id, "user_id": uid, "week_start": start, "points": points, "rank": rank}
        for rank, uid, _name, _code, points in _ranked(_member_points(db, group_id))
    ]
    if rows:
        db.execute(insert(GroupPointsSnapshot).values(rows).on_conflict_do_nothing(constraint="uq_group_points_snapshot"))
        # Older weeks are never read again.
        db.execute(delete(GroupPointsSnapshot).where(GroupPointsSnapshot.group_id == group_id, GroupPointsSnapshot.week_start < start))


def place_in_group(db: Session, student_id: int, group: StudentGroup, actor: User | None) -> bool:
    """Put a student in `group`, moving them (and their points) out of any other group.
    Returns False if they were already in it. The caller commits and audits."""
    current = db.scalar(select(GroupMembership).where(GroupMembership.user_id == student_id))
    if current and current.group_id == group.id:
        return False
    if current:
        moving = db.scalar(select(GroupPoints).where(GroupPoints.group_id == current.group_id, GroupPoints.user_id == student_id))
        if moving:
            # A row left behind in the target group from an earlier stay is replaced by the moving one.
            db.execute(delete(GroupPoints).where(GroupPoints.group_id == group.id, GroupPoints.user_id == student_id))
            moving.group_id = group.id
            # The events behind the total go with it (services/points.py).
            db.execute(update(PointEvent).where(PointEvent.user_id == student_id, PointEvent.group_id == current.group_id).values(group_id=group.id))
        db.delete(current)
        db.flush()
    db.add(GroupMembership(group_id=group.id, user_id=student_id, added_by=actor.id if actor else None))
    db.flush()
    return True


def remove_from_group(db: Session, group: StudentGroup, student_id: int) -> bool:
    """Take a student out of a group. Their points row stays, in case they come back."""
    row = db.scalar(select(GroupMembership).where(GroupMembership.group_id == group.id, GroupMembership.user_id == student_id))
    if not row:
        return False
    db.delete(row)
    return True


def set_points(db: Session, academy_id: int, group: StudentGroup, student_id: int, points: int, actor: User, request: Request | None) -> None:
    if not db.scalar(select(GroupMembership.id).where(GroupMembership.group_id == group.id, GroupMembership.user_id == student_id)):
        raise NotFoundError(code="MEMBERSHIP_NOT_FOUND", message="الطالب مش في الجروب ده")
    from app.services import points as points_svc

    row = db.scalar(select(GroupPoints).where(GroupPoints.group_id == group.id, GroupPoints.user_id == student_id).with_for_update())
    old = row.points if row else 0
    # The pencil / ±10 sets a total; what is stored is the change (a manual_adjust event).
    points_svc.manual_change(db, academy_id=academy_id, group_id=group.id, user_id=student_id, delta=points - old, actor_id=actor.id)
    record_audit(
        db, academy_id=academy_id, actor=actor, action="points.set", entity_type="user", entity_id=str(student_id),
        summary={"group_id": group.id, "from": old, "to": points}, request=request,
    )
    db.commit()


def student_points_card(db: Session, user: User, group_ids: frozenset[int], known_courses: dict | None = None) -> PointsCardOut | None:
    """The student's own group card (SPEC §4). The group comes from the student's own membership,
    never from the request, so a student only ever sees their own group's board. `known_courses`
    (id -> the dashboard's course card) spares reading the group's course a second time."""
    from app.models.academy import AcademySettings

    if not group_ids:
        return None
    group = db.get(StudentGroup, next(iter(group_ids)))
    if group is None:
        return None
    standings = group_standings(db, group, with_scores=False)
    me = next((s for s in standings if s.student_id == user.id), None)
    if me is None:
        return None
    settings_row = db.get(AcademySettings, group.academy_id)
    thresholds = thresholds_or_default(settings_row.sticker_thresholds if settings_row else None)
    stickers = [StickerOut(name=n, threshold=t, unlocked=me.points >= t) for n, t in zip(STICKER_NAMES, thresholds)]
    next_sticker = None
    for i, sticker in enumerate(stickers):
        if not sticker.unlocked:
            floor = thresholds[i - 1] if i else 0
            span = sticker.threshold - floor
            next_sticker = NextStickerOut(
                name=sticker.name, points_needed=sticker.threshold - me.points,
                progress_percent=max(0, min(100, round((me.points - floor) / span * 100))) if span else 0,
            )
            break
    course = (known_courses or {}).get(group.course_id) or (db.get(Course, group.course_id) if group.course_id else None)
    stage = CourseStage(course.stage) if course is not None else None
    exams_done = exams_total = basics_done = basics_total = 0
    if course is not None and stage == CourseStage.advanced:
        basics_done, basics_total = basics_lessons(db, user.id, course.track)
        # Same rule as the groups screen (group_stats): the mocks this group can take
        # (exam_scope.mocks_for_group), solved = a finished attempt.
        exams_total, exams_done = db.execute(
            select(
                func.count(distinct(Exam.id)),
                func.count(distinct(ExamAttempt.exam_id)),
            )
            .select_from(Exam)
            .outerjoin(
                ExamAttempt,
                and_(
                    ExamAttempt.exam_id == Exam.id,
                    ExamAttempt.user_id == user.id,
                    ExamAttempt.status.in_((AttemptStatus.submitted, AttemptStatus.expired)),
                ),
            )
            .where(mocks_for_group(group.id, course.id))
        ).one()
    return PointsCardOut(
        group_name=group.name, stage=stage.value if stage else None, track=CourseTrack(course.track).value if course else None,
        course_id=course.id if course else None, course_title=course.title if course else None,
        exams_done=exams_done, exams_total=exams_total, basics_done=basics_done, basics_total=basics_total,
        points=me.points, rank=me.rank, of=len(standings), next_sticker=next_sticker, stickers=stickers,
        board=[LeaderboardRow(rank=s.rank, full_name=s.full_name, points=s.points, trend=s.trend, is_me=s.student_id == user.id) for s in standings],
    )


def basics_lessons(db: Session, user_id: int, track) -> tuple[int, int]:
    """(lessons with a video she finished, all lessons) in the Basics of her track that she has
    access to (an Advanced group keeps its track's Basics as review)."""
    from app.services.access import course_grants

    basics = select(Course.id).where(
        Course.id.in_(list(course_grants(db, user_id))), Course.track == track, Course.stage == CourseStage.basics,
    )
    total = db.scalar(select(func.count(Lesson.id)).join(Section, Section.id == Lesson.section_id).where(Section.course_id.in_(basics))) or 0
    done = db.scalar(
        select(func.count(distinct(LessonWatch.lesson_id)))
        .join(Lesson, and_(Lesson.id == LessonWatch.lesson_id, watched()))
        .join(Section, Section.id == Lesson.section_id)
        .where(LessonWatch.user_id == user_id, Section.course_id.in_(basics))
    ) or 0
    return int(done), int(total)
