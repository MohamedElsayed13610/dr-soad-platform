"""Parent accounts (SPEC §12, §16 D11–D12): one per phone number, made when a parent first logs in
with a child's code (services/parent_auth.py), linked to one or more children; teacher notes.

A parent sees a linked child only while that child's portal is on and their guardian phone is still
this parent's phone, so switching the portal off, or changing the phone, closes it at once.
"""
from __future__ import annotations

from fastapi import Request
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.phone import normalize_phone
from app.models.identity import StudentProfile, User, UserRole
from app.models.parents import ParentLink, ParentProfile, StudentNote
from app.schemas.parents import NoteIn, NoteOut, NotePatch, ParentPortalOut
from app.services.audit import record_audit
from app.services.parent_auth import portal_open


def portal_status(db: Session, student: User) -> ParentPortalOut:
    """«بوابة ولي الأمر» on the student file: the switch, whether the guardian phone can log in, and
    whether a parent has used it."""
    profile = db.get(StudentProfile, student.id)
    phone = normalize_phone(profile.guardian_phone) if profile else None
    logins = list(db.scalars(
        select(User.last_login_at).join(ParentLink, ParentLink.parent_user_id == User.id)
        .join(ParentProfile, ParentProfile.user_id == User.id)
        .where(ParentLink.student_user_id == student.id, ParentProfile.phone == phone, User.last_login_at.is_not(None))
    ).all()) if phone else []
    return ParentPortalOut(
        enabled=bool(profile and profile.parent_portal_enabled), phone_ok=phone is not None,
        open=portal_open(profile) is not None, has_logged_in=bool(logins), last_login_at=max(logins, default=None),
    )


def set_portal(db: Session, academy_id: int, student: User, enabled: bool, actor: User, request: Request | None) -> ParentPortalOut:
    profile = db.get(StudentProfile, student.id)
    if profile is None:
        raise NotFoundError(code="STUDENT_NOT_FOUND", message="الطالب ده مش موجود")
    if profile.parent_portal_enabled != enabled:
        profile.parent_portal_enabled = enabled
        record_audit(
            db, academy_id=academy_id, actor=actor, action="parent.portal.on" if enabled else "parent.portal.off",
            entity_type="user", entity_id=str(student.id), request=request,
        )
        db.commit()
    return portal_status(db, student)


def unlink_mismatched(db: Session, student_id: int, guardian_phone: str | None) -> int:
    """The student's guardian phone changed: links from parents with another phone go (Phase R4.4).
    Returns how many."""
    phone = normalize_phone(guardian_phone)
    stale = select(ParentLink.id).join(ParentProfile, ParentProfile.user_id == ParentLink.parent_user_id).where(ParentLink.student_user_id == student_id)
    if phone:
        stale = stale.where(ParentProfile.phone != phone)
    ids = list(db.scalars(stale).all())
    if ids:
        db.execute(delete(ParentLink).where(ParentLink.id.in_(ids)))
    return len(ids)


def _visible(db: Session, parent: User):
    """Linked children this parent may see now (portal on, guardian phone = the parent's phone)."""
    mine = db.scalar(select(ParentProfile.phone).where(ParentProfile.user_id == parent.id))
    rows = db.execute(
        select(User, StudentProfile).join(ParentLink, ParentLink.student_user_id == User.id)
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .where(ParentLink.parent_user_id == parent.id, User.role == UserRole.student, User.is_active.is_(True))
        .order_by(ParentLink.id)
    ).all()
    return [user for user, profile in rows if mine and portal_open(profile) == mine]


def children_of(db: Session, parent: User) -> list[User]:
    return _visible(db, parent)


def child_of(db: Session, parent: User, student_id: int) -> User:
    """The child, only if this parent may see them; the same 404 otherwise (ids can't be probed)."""
    for child in _visible(db, parent):
        if child.id == student_id:
            return child
    raise NotFoundError(code="CHILD_NOT_FOUND", message="مش لاقيين الطالب ده")


# ------------------------------------------------------------------------------------- notes ----

def _note_out(note: StudentNote, names: dict[int, str]) -> NoteOut:
    return NoteOut(
        id=note.id, body=note.body, visible_to_parent=note.visible_to_parent, created_at=note.created_at,
        created_by_name=names.get(note.created_by or 0, ""),
    )


def list_notes(db: Session, student_id: int, *, parent_only: bool = False, limit: int = 50) -> list[NoteOut]:
    stmt = select(StudentNote).where(StudentNote.user_id == student_id)
    if parent_only:
        stmt = stmt.where(StudentNote.visible_to_parent.is_(True))
    notes = db.scalars(stmt.order_by(StudentNote.created_at.desc(), StudentNote.id.desc()).limit(limit)).all()
    authors = {n.created_by for n in notes if n.created_by}
    names = dict(db.execute(select(User.id, User.full_name).where(User.id.in_(authors))).all()) if authors else {}
    return [_note_out(n, names) for n in notes]


def add_note(db: Session, academy_id: int, student: User, payload: NoteIn, actor: User, request: Request | None) -> NoteOut:
    note = StudentNote(user_id=student.id, body=payload.body.strip(), visible_to_parent=payload.visible_to_parent, created_by=actor.id)
    db.add(note)
    db.flush()
    record_audit(db, academy_id=academy_id, actor=actor, action="student.note.add", entity_type="user", entity_id=str(student.id), summary={"note_id": note.id, "visible_to_parent": note.visible_to_parent}, request=request)
    db.commit()
    db.refresh(note)
    return _note_out(note, {actor.id: actor.full_name})


def _note(db: Session, academy_id: int, note_id: int) -> StudentNote:
    note = db.scalar(select(StudentNote).join(User, User.id == StudentNote.user_id).where(StudentNote.id == note_id, User.academy_id == academy_id))
    if not note:
        raise NotFoundError(code="NOTE_NOT_FOUND", message="الملاحظة مش موجودة")
    return note


def update_note(db: Session, academy_id: int, note_id: int, payload: NotePatch, actor: User, request: Request | None) -> NoteOut:
    note = _note(db, academy_id, note_id)
    if payload.body is not None:
        note.body = payload.body.strip()
    if payload.visible_to_parent is not None:
        note.visible_to_parent = payload.visible_to_parent
    record_audit(db, academy_id=academy_id, actor=actor, action="student.note.update", entity_type="user", entity_id=str(note.user_id), summary={"note_id": note.id, "visible_to_parent": note.visible_to_parent}, request=request)
    db.commit()
    names = dict(db.execute(select(User.id, User.full_name).where(User.id == note.created_by)).all()) if note.created_by else {}
    return _note_out(note, names)


def delete_note(db: Session, academy_id: int, note_id: int, actor: User, request: Request | None) -> None:
    note = _note(db, academy_id, note_id)
    record_audit(db, academy_id=academy_id, actor=actor, action="student.note.delete", entity_type="user", entity_id=str(note.user_id), summary={"note_id": note.id}, request=request)
    db.delete(note)
    db.commit()
