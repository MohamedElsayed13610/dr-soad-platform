"""«ملف الجروب» (PHASE-R R6, design v2 Main `group`): the group page in one request.

Every number is about the group's current members and its stage's exams (the group's course), with the
tries that count (graded, scored, not replaced by a re-opened try), in percent. A fixed number of
queries whatever the group's size or history.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.core.stickers import STICKER_NAMES, thresholds_or_default
from app.models.academy import AcademySettings
from app.models.courses import Lesson, Section
from app.models.exams import AttemptStatus, Exam, ExamAnswer, ExamAttempt, ExamChoice, ExamQuestion
from app.models.groups import StudentGroup
from app.models.identity import StudentProfile
from app.models.live import AttendanceRecord, AttendanceStatus, LiveSession
from app.schemas.groups import GroupFileExam, GroupFileLesson, GroupFileMember, GroupFileOut, GroupFileSession
from app.services import group_points, group_stats
from app.services import groups as groups_svc
from app.services.exam_scope import scored
from app.services.group_reports import group_sessions_clause

_FINISHED = (AttemptStatus.submitted, AttemptStatus.expired)
_ATTENDED = (AttendanceStatus.present, AttendanceStatus.late)
LAST = 12


def _first_name(name: str) -> str:
    return name.split()[0] if name.split() else name


def group_file(db: Session, group: StudentGroup) -> GroupFileOut:
    card = group_stats.group_cards(db, [group])[0]
    standings = group_points.group_standings(db, group, with_scores=False)
    ids = [s.student_id for s in standings]
    members = {
        s.student_id: GroupFileMember(
            student_id=s.student_id, full_name=s.full_name, student_code=s.student_code, points=s.points, rank=s.rank, trend=s.trend,
        )
        for s in standings
    }
    out = GroupFileOut(detail=groups_svc.group_detail(db, group), group=card, members=list(members.values()), exams=[], sessions=[], lessons=[])
    if not ids:
        return out

    for uid, phone, address in db.execute(
        select(StudentProfile.user_id, StudentProfile.phone, StudentProfile.address).where(StudentProfile.user_id.in_(ids))
    ).all():
        members[uid].phone, members[uid].address = phone or "", address or ""
    row = db.get(AcademySettings, group.academy_id)
    thresholds = thresholds_or_default(row.sticker_thresholds if row else None)
    for m in members.values():
        unlocked = [n for n, t in zip(STICKER_NAMES, thresholds) if m.points >= t]
        m.sticker = unlocked[-1] if unlocked else None

    _scores(db, group, ids, members, out)
    _attendance(db, group, ids, members, out)
    return out


def _scores(db: Session, group: StudentGroup, ids: list[int], members: dict[int, GroupFileMember], out: GroupFileOut) -> None:
    if group.course_id is None:
        return
    attempts = db.execute(
        select(ExamAttempt.id, ExamAttempt.user_id, ExamAttempt.exam_id, ExamAttempt.percentage, ExamAttempt.submitted_at, Exam.title, Exam.kind)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(
            ExamAttempt.user_id.in_(ids), Exam.course_id == group.course_id, ExamAttempt.status.in_(_FINISHED),
            ExamAttempt.superseded_by_id.is_(None), ExamAttempt.submitted_at.is_not(None), scored(),
        )
        .order_by(ExamAttempt.submitted_at, ExamAttempt.id)
    ).all()
    if not attempts:
        return
    per_user: dict[int, list[int]] = defaultdict(list)
    per_exam: dict[int, list[tuple[int, int]]] = defaultdict(list)
    exam_info: dict[int, tuple[str, str]] = {}
    for _aid, uid, exam_id, pct, _at, title, kind in attempts:
        per_user[uid].append(pct)
        per_exam[exam_id].append((pct, uid))
        exam_info.setdefault(exam_id, (title, kind.value))
    # Each member's average is group_stats.member_averages(), the same number the card's group
    # average is built from (foundation rule 1.3.11).
    averages = group_stats.member_averages(db, [group])[group.id]
    for uid, values in per_user.items():
        m = members[uid]
        m.average, m.exams = round(averages.get(uid, sum(values) / len(values))), len(values)
        m.last_change = values[-1] - values[-2] if len(values) > 1 else None
    # Exams in the order the group first handed them in; the last 12.
    for exam_id in list(per_exam)[-LAST:]:
        rows = sorted(per_exam[exam_id], key=lambda r: (-r[0], members[r[1]].full_name))
        (top, top_uid), (low, low_uid) = rows[0], rows[-1]
        title, kind = exam_info[exam_id]
        out.exams.append(GroupFileExam(
            exam_id=exam_id, title=title, kind=kind, solved=len({uid for _, uid in rows}), mean=round(sum(r[0] for r in rows) / len(rows)),
            top_name=_first_name(members[top_uid].full_name), top=top, low_name=_first_name(members[low_uid].full_name), low=low,
            below_half=sum(1 for r in rows if r[0] < 50),
        ))

    # The lesson matrix: right / all per member and lesson (skipped counts as not right).
    right = case((ExamChoice.id.is_not(None), 1), else_=0)
    cells = db.execute(
        select(ExamAttempt.user_id, Lesson.id, Lesson.title, Section.position, Lesson.position, func.count(ExamQuestion.id), func.sum(right))
        .select_from(ExamAttempt)
        .join(ExamQuestion, ExamQuestion.exam_id == ExamAttempt.exam_id)
        .join(Lesson, Lesson.id == ExamQuestion.lesson_id)
        .join(Section, Section.id == Lesson.section_id)
        .outerjoin(ExamAnswer, and_(ExamAnswer.attempt_id == ExamAttempt.id, ExamAnswer.question_id == ExamQuestion.id))
        .outerjoin(ExamChoice, and_(ExamChoice.id == ExamAnswer.choice_id, ExamChoice.is_correct.is_(True)))
        .where(ExamAttempt.id.in_([a[0] for a in attempts]))
        .group_by(ExamAttempt.user_id, Lesson.id, Lesson.title, Section.position, Lesson.position)
    ).all()
    lessons: dict[int, tuple[str, int, int]] = {}
    totals: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for uid, lesson_id, title, section_pos, lesson_pos, n, ok in cells:
        ok = int(ok or 0)
        members[uid].lessons[lesson_id] = round(ok / n * 100) if n else 0
        lessons[lesson_id] = (title, section_pos or 0, lesson_pos or 0)
        totals[lesson_id][0] += n
        totals[lesson_id][1] += ok
    out.lessons = [
        GroupFileLesson(lesson_id=lid, title=title, average=round(totals[lid][1] / totals[lid][0] * 100) if totals[lid][0] else 0)
        for lid, (title, _s, _p) in sorted(lessons.items(), key=lambda kv: (kv[1][1], kv[1][2], kv[0]))
    ]


def _attendance(db: Session, group: StudentGroup, ids: list[int], members: dict[int, GroupFileMember], out: GroupFileOut) -> None:
    sessions = db.execute(
        select(LiveSession.id, LiveSession.title, LiveSession.starts_at)
        .where(group_sessions_clause(group), LiveSession.starts_at <= func.now())
        .order_by(LiveSession.starts_at.desc(), LiveSession.id.desc())
        .limit(LAST)
    ).all()
    if not sessions:
        return
    records = db.execute(
        select(AttendanceRecord.live_session_id, AttendanceRecord.user_id, AttendanceRecord.status)
        .where(AttendanceRecord.live_session_id.in_([s[0] for s in sessions]), AttendanceRecord.user_id.in_(ids))
    ).all()
    by_session: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    by_user: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for sid, uid, status in records:
        by_session[sid][0] += 1
        by_user[uid][0] += 1
        if status in _ATTENDED:
            by_session[sid][1] += 1
            by_user[uid][1] += 1
    out.sessions = [
        GroupFileSession(session_id=sid, title=title, starts_at=starts_at, marked=by_session[sid][0], attended=by_session[sid][1])
        for sid, title, starts_at in reversed(sessions)
    ]
    for uid, (n, ok) in by_user.items():
        members[uid].attendance = round(ok / n * 100) if n else None
