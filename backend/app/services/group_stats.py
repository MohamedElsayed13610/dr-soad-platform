"""Group cards for the groups screen (docs/dr-soad/SPEC.md §4, design v2 Main.dc.html `groups`).

Every number is about the group's *current* course and its current members:
- progress: Basics = lessons finished per student on average (lessons with a video only,
  lesson_scope), out of the course's lessons; Advanced = mocks solved per student on average, out
  of the mocks the group can take (exam_scope.mocks_for_group: not another group's exam). The
  percentage is worked out from the rounded figure shown beside it, so the two never disagree;
- attendance: present + late over all marked rows of the course's sessions for this group
  (sessions for the whole course or for this group), the same rate as the student pages;
- average: member_averages() / group_average(), the one definition the group page and the
  student file use too.
Eight queries for any number of groups.
"""

from __future__ import annotations

from sqlalchemy import and_, distinct, func, or_, select, tuple_
from sqlalchemy.orm import Session

from app.models.courses import Course, CourseStage, Lesson, LessonWatch, Section
from app.models.exams import AttemptStatus, Exam, ExamAttempt
from app.models.groups import GroupMembership, StudentGroup
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.groups import GroupCard, GroupsBoardOut
from app.services.exam_scope import mocks_for_group, scored
from app.services.lesson_scope import watched

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)


def group_cards(db: Session, groups: list[StudentGroup]) -> list[GroupCard]:
    if not groups:
        return []
    ids = [g.id for g in groups]
    course_ids = {g.course_id for g in groups if g.course_id}
    courses = {c.id: c for c in db.scalars(select(Course).where(Course.id.in_(course_ids))).all()} if course_ids else {}
    members = dict(db.execute(
        select(GroupMembership.group_id, func.count()).where(GroupMembership.group_id.in_(ids)).group_by(GroupMembership.group_id)
    ).all())

    lessons_total: dict[int, int] = {}
    exams_total: dict[int, int] = {}
    lessons_done: dict[int, int] = {}
    exam_stats: dict[int, tuple[int, float | None]] = {}
    attendance: dict[int, dict[AttendanceStatus, int]] = {}
    if course_ids:
        lessons_total = dict(db.execute(
            select(Section.course_id, func.count(Lesson.id)).join(Lesson, Lesson.section_id == Section.id)
            .where(Section.course_id.in_(course_ids)).group_by(Section.course_id)
        ).all())
        exams_total = dict(db.execute(
            select(StudentGroup.id, func.count(Exam.id))
            .join(Exam, mocks_for_group(StudentGroup.id, StudentGroup.course_id))
            .where(StudentGroup.id.in_(ids)).group_by(StudentGroup.id)
        ).all())
        in_group = (GroupMembership.group_id.in_(ids),)
        lessons_done = dict(db.execute(
            select(GroupMembership.group_id, func.count(LessonWatch.id))
            .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
            .join(LessonWatch, LessonWatch.user_id == GroupMembership.user_id)
            .join(Lesson, and_(Lesson.id == LessonWatch.lesson_id, watched()))
            .join(Section, and_(Section.id == Lesson.section_id, Section.course_id == StudentGroup.course_id))
            .where(*in_group).group_by(GroupMembership.group_id)
        ).all())
        exam_stats = {
            gid: (int(solved), None)
            for gid, solved in db.execute(
                select(GroupMembership.group_id, func.count(distinct(tuple_(ExamAttempt.user_id, ExamAttempt.exam_id))))
                .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
                .join(ExamAttempt, and_(ExamAttempt.user_id == GroupMembership.user_id, ExamAttempt.status.in_(_FINISHED)))
                .join(Exam, and_(Exam.id == ExamAttempt.exam_id, mocks_for_group(StudentGroup.id, StudentGroup.course_id)))
                .where(*in_group).group_by(GroupMembership.group_id)
            ).all()
        }
        for gid, status, count in db.execute(
            select(GroupMembership.group_id, AttendanceRecord.status, func.count())
            .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
            .join(AttendanceRecord, AttendanceRecord.user_id == GroupMembership.user_id)
            .join(LiveSession, and_(
                LiveSession.id == AttendanceRecord.live_session_id, LiveSession.course_id == StudentGroup.course_id,
                or_(LiveSession.group_id.is_(None), LiveSession.group_id == StudentGroup.id),
            ))
            .where(*in_group).group_by(GroupMembership.group_id, AttendanceRecord.status)
        ).all():
            attendance.setdefault(gid, {})[status] = count

    averages = member_averages(db, groups)
    cards = []
    for g in groups:
        course = courses.get(g.course_id) if g.course_id else None
        count = members.get(g.id, 0)
        advanced = course is not None and course.stage == CourseStage.advanced
        if course is None:
            done_sum, total = 0, 0
        elif advanced:
            done_sum, total = exam_stats.get(g.id, (0, None))[0], exams_total.get(g.id, 0)
        else:
            done_sum, total = lessons_done.get(g.id, 0), lessons_total.get(course.id, 0)
        per_student = done_sum / count if count else 0
        marks = attendance.get(g.id, {})
        marked = sum(marks.values())
        attended = marks.get(AttendanceStatus.present, 0) + marks.get(AttendanceStatus.late, 0)
        avg = group_average(averages.get(g.id, {}))
        done = round(per_student)
        cards.append(GroupCard(
            id=g.id, name=g.name, schedule_text=g.schedule_text or "",
            course_id=course.id if course else None, course_title=course.title if course else None,
            track=course.track.value if course else None, stage=course.stage.value if course else None,
            members_count=count, progress_done=done, progress_total=total,
            progress_percent=min(100, round(done / total * 100)) if total else 0,
            attendance_percent=round(attended / marked * 100) if marked else None,
            average_percent=avg, color_key=g.color_key,
        ))
    return cards


def member_averages(db: Session, groups: list[StudentGroup]) -> dict[int, dict[int, float]]:
    """Foundation rule 1.3.11, the one definition of a group's average. Per group, each current
    member's mean % over their finished tries that count (graded, scored, not replaced by a
    re-opened try) on the group's stage exams. Members with no such try are left out."""
    out: dict[int, dict[int, float]] = {g.id: {} for g in groups}
    ids = [g.id for g in groups if g.course_id]
    if not ids:
        return out
    for gid, uid, avg in db.execute(
        select(GroupMembership.group_id, ExamAttempt.user_id, func.avg(ExamAttempt.percentage))
        .join(StudentGroup, StudentGroup.id == GroupMembership.group_id)
        .join(ExamAttempt, and_(
            ExamAttempt.user_id == GroupMembership.user_id, ExamAttempt.status.in_(_FINISHED),
            ExamAttempt.superseded_by_id.is_(None), ExamAttempt.submitted_at.is_not(None),
        ))
        .join(Exam, and_(Exam.id == ExamAttempt.exam_id, Exam.course_id == StudentGroup.course_id, scored()))
        .where(GroupMembership.group_id.in_(ids)).group_by(GroupMembership.group_id, ExamAttempt.user_id)
    ).all():
        out[gid][uid] = float(avg)
    return out


def group_average(per_member: dict[int, float]) -> int | None:
    """The mean of the members' averages, rounded; None before anyone has a try that counts."""
    return round(sum(per_member.values()) / len(per_member)) if per_member else None


def groups_board(db: Session, academy_id: int) -> GroupsBoardOut:
    groups = db.scalars(select(StudentGroup).where(StudentGroup.academy_id == academy_id).order_by(StudentGroup.name)).all()
    cards = group_cards(db, list(groups))
    return GroupsBoardOut(
        basics=[c for c in cards if c.stage == "basics"],
        advanced=[c for c in cards if c.stage == "advanced"],
        no_course=[c for c in cards if c.stage is None],
    )
