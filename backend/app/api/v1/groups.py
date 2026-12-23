from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin
from app.db.session import get_db
from app.models.identity import User
from app.schemas.common import Page
from app.schemas.groups import (
    GradeBulkAdd,
    GradeBulkAddOut,
    GroupCreate,
    GroupFileOut,
    GroupIn,
    GroupMembersAdd,
    GroupMembersAddOut,
    GroupOut,
    GroupsBoardOut,
    GroupStandingsOut,
    MoveMemberIn,
    MoveStudentsIn,
    MoveStudentsOut,
    PointsUpdate,
    StageOut,
)
from app.schemas.students import StudentRow
from app.services import group_file as group_file_svc
from app.services import group_points as points_svc
from app.services import group_stats
from app.services import groups as svc
from app.services import stages as stages_svc
from app.services import students as students_svc

router = APIRouter(prefix="/admin/groups", tags=["admin:groups"])


@router.get("", response_model=Page[GroupOut])
def list_groups(q: str | None = None, page: int = 1, page_size: int = Query(default=25, le=100), _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.list_groups(db, academy_id, q, page, page_size)


@router.post("", response_model=GroupOut, status_code=201)
def create_group(payload: GroupCreate, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.create_group(db, academy_id, payload, admin, request)


# Declared before "/{group_id}" so "board" is never parsed as a group id.
@router.get("/board", response_model=GroupsBoardOut)
def groups_board(_: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """The groups screen in one request: Basics / Advanced lanes with their cards (SPEC §4)."""
    return group_stats.groups_board(db, academy_id)


@router.post("/move-students", response_model=MoveStudentsOut)
def move_students(payload: MoveStudentsIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """Move the selected students, with their points, to an existing or a new group (SPEC §16 D4)."""
    return svc.move_students(db, academy_id, payload, admin, request)


@router.get("/stages", response_model=list[StageOut])
def list_stages(_: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """The four stages (admin الدروس tabs, group form); their courses are made on first use."""
    return [
        StageOut(track=r.track.value, stage=r.stage.value, label=stages_svc.stage_label(r.track, r.stage), course_id=r.course_id,
                 lessons_count=r.lessons_count, duplicated=r.duplicated)
        for r in stages_svc.all_stages(db, academy_id)
    ]


@router.get("/{group_id}", response_model=GroupOut)
def get_group(group_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    return svc.group_detail(db, group)


@router.patch("/{group_id}", response_model=GroupOut)
def update_group(group_id: int, payload: GroupIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    return svc.update_group(db, academy_id, group, payload, admin, request)


@router.delete("/{group_id}", status_code=204)
def delete_group(group_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    svc.delete_group(db, academy_id, group, admin, request)


@router.get("/{group_id}/members", response_model=Page[StudentRow])
def list_members(group_id: int, q: str | None = None, page: int = 1, page_size: int = Query(default=25, le=100), _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    svc.get_group_or_404(db, academy_id, group_id)
    return students_svc.list_students(db, academy_id, q=q, grade=None, subscription=None, group_id=group_id, course_id=None, active=None, sort=None, page=page, page_size=page_size)


@router.post("/{group_id}/members", response_model=GroupMembersAddOut)
def add_members(group_id: int, payload: GroupMembersAdd, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    added = svc.add_members(db, academy_id, group, payload.student_ids, admin, request)
    return GroupMembersAddOut(added=added)


@router.delete("/{group_id}/members/{student_id}", status_code=204)
def remove_member(group_id: int, student_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    svc.remove_member(db, academy_id, group, student_id, admin, request)


@router.post("/{group_id}/members/by-grade", response_model=GradeBulkAddOut)
def add_by_grade(group_id: int, payload: GradeBulkAdd, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    group = svc.get_group_or_404(db, academy_id, group_id)
    count = svc.add_by_grade(db, academy_id, group, payload.grade_level, payload.dry_run, admin, request)
    return GradeBulkAddOut(would_add=count if payload.dry_run else None, added=None if payload.dry_run else count)


@router.get("/{group_id}/file", response_model=GroupFileOut)
def group_file(group_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """«ملف الجروب» (PHASE-R R6): the group page's numbers in one request."""
    group = svc.get_group_or_404(db, academy_id, group_id)
    return group_file_svc.group_file(db, group)


@router.get("/{group_id}/standings", response_model=GroupStandingsOut)
def group_standings(group_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """Side panel: the group's card and its members ranked by points, with score and weekly trend."""
    group = svc.get_group_or_404(db, academy_id, group_id)
    return svc.standings(db, group)


@router.put("/{group_id}/points/{student_id}", response_model=GroupStandingsOut)
def set_points(group_id: int, student_id: int, payload: PointsUpdate, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """Manual points (SPEC §4: points are per group and set by hand). Returns the new standings."""
    group = svc.get_group_or_404(db, academy_id, group_id)
    points_svc.set_points(db, academy_id, group, student_id, payload.points, admin, request)
    return svc.standings(db, group)


@router.post("/{group_id}/members/{student_id}/move", response_model=GroupStandingsOut)
def move_member(group_id: int, student_id: int, payload: MoveMemberIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """Move a student to another group with their points. Returns the source group's new standings."""
    group = svc.get_group_or_404(db, academy_id, group_id)
    to_group = svc.get_group_or_404(db, academy_id, payload.to_group_id)
    svc.move_member(db, academy_id, group, student_id, to_group, admin, request)
    return svc.standings(db, group)
