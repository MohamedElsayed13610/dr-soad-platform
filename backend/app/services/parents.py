"""Parent accounts (SPEC §12): made from the add-student form or the student profile, one login
per phone number, linked to one or more children; teacher notes."""
from __future__ import annotations

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.phone import normalize_phone
from app.core.search import normalize_search_text
from app.core.security import generate_password, hash_password
from app.models.identity import User, UserRole
from app.models.parents import ParentLink, ParentProfile, StudentNote
from app.schemas.parents import NoteIn, NoteOut, NotePatch, ParentPortalOut
from app.services.audit import record_audit
from app.services.auth_service import revoke_all_sessions


def _parent_of(db: Session, student_id: int) -> tuple[User, ParentProfile] | None:
    row = db.execute(
        select(User, ParentProfile).join(ParentLink, ParentLink.parent_user_id == User.id)
        .join(ParentProfile, ParentProfile.user_id == User.id)
        .where(ParentLink.student_user_id == student_id).order_by(ParentLink.id).limit(1)
    ).first()
    return (row[0], row[1]) if row else None


def portal_status(db: Session, student_id: int) -> ParentPortalOut:
    found = _parent_of(db, student_id)
    if not found:
        return ParentPortalOut(enabled=False)
    parent, profile = found
    siblings = db.scalar(select(func.count()).select_from(ParentLink).where(
        ParentLink.parent_user_id == parent.id, ParentLink.student_user_id != student_id,
    )) or 0
    return ParentPortalOut(
        enabled=parent.is_active, parent_id=parent.id, name=parent.full_name, phone=profile.phone,
        relation=profile.relation, has_logged_in=parent.last_login_at is not None, siblings=siblings,
    )


def enable_portal(
    db: Session, academy_id: int, student: User, *, name: str, phone: str, relation: str, actor: User,
    request: Request | None, commit: bool = True,
) -> str | None:
    """Link the student to the parent account of this phone, creating it if needed. Returns the
    generated code when one was made (new account, or a disabled one switched back on)."""
    number = normalize_phone(phone)
    if not number:
        raise ValidationAppError(code="PHONE_INVALID", message="رقم موبايل ولي الأمر مش صحيح")
    current = _parent_of(db, student.id)
    if current and current[1].phone != number:
        raise ConflictError(code="PORTAL_OTHER_PARENT", message="الطالب ده مربوط بولي أمر تاني، اقفل البوابة الأول")

    code: str | None = None
    row = db.execute(
        select(User, ParentProfile).join(ParentProfile, ParentProfile.user_id == User.id).where(ParentProfile.phone == number)
    ).first()
    if row:
        parent, profile = row[0], row[1]
        if parent.academy_id != academy_id:
            raise ConflictError(code="PHONE_TAKEN", message="الرقم ده مستخدم")
        if not parent.is_active:
            code = generate_password()
            parent.password_hash = hash_password(code)
            parent.must_change_password = True
            parent.is_active = True
        if relation and not profile.relation:
            profile.relation = relation.strip()
    else:
        code = generate_password()
        full = (name or "").strip() or f"ولي أمر {student.full_name}"
        parent = User(
            academy_id=academy_id, role=UserRole.parent, full_name=full[:120], full_name_search=normalize_search_text(full),
            password_hash=hash_password(code), must_change_password=True,
        )
        db.add(parent)
        db.flush()
        db.add(ParentProfile(user_id=parent.id, phone=number, relation=(relation or "").strip()))

    if not db.scalar(select(ParentLink.id).where(ParentLink.parent_user_id == parent.id, ParentLink.student_user_id == student.id)):
        db.add(ParentLink(parent_user_id=parent.id, student_user_id=student.id))
    record_audit(
        db, academy_id=academy_id, actor=actor, action="parent.portal.enable", entity_type="user", entity_id=str(student.id),
        summary={"parent_id": parent.id, "new_code": code is not None}, request=request,
    )
    if commit:
        db.commit()
    return code


def reset_code(db: Session, academy_id: int, student: User, actor: User, request: Request | None) -> str:
    found = _parent_of(db, student.id)
    if not found or not found[0].is_active:
        raise NotFoundError(code="PORTAL_OFF", message="بوابة ولي الأمر مش شغالة للطالب ده")
    parent = found[0]
    code = generate_password()
    parent.password_hash = hash_password(code)
    parent.must_change_password = True
    revoke_all_sessions(db, parent.id, commit=False)
    record_audit(db, academy_id=academy_id, actor=actor, action="parent.portal.reset", entity_type="user", entity_id=str(student.id), summary={"parent_id": parent.id}, request=request)
    db.commit()
    return code


def disable_portal(db: Session, academy_id: int, student: User, actor: User, request: Request | None) -> None:
    """Unlink this child; an account left with no children is switched off and signed out."""
    found = _parent_of(db, student.id)
    if not found:
        return
    parent = found[0]
    link = db.scalar(select(ParentLink).where(ParentLink.parent_user_id == parent.id, ParentLink.student_user_id == student.id))
    if link:
        db.delete(link)
        db.flush()
    if not db.scalar(select(ParentLink.id).where(ParentLink.parent_user_id == parent.id).limit(1)):
        parent.is_active = False
        revoke_all_sessions(db, parent.id, commit=False)
    record_audit(db, academy_id=academy_id, actor=actor, action="parent.portal.disable", entity_type="user", entity_id=str(student.id), summary={"parent_id": parent.id}, request=request)
    db.commit()


def children_of(db: Session, parent: User) -> list[User]:
    return list(db.scalars(
        select(User).join(ParentLink, ParentLink.student_user_id == User.id)
        .where(ParentLink.parent_user_id == parent.id, User.role == UserRole.student).order_by(ParentLink.id)
    ).all())


def child_of(db: Session, parent: User, student_id: int) -> User:
    """The child, only if linked to this parent; the same 404 otherwise (ids can't be probed)."""
    student = db.scalar(
        select(User).join(ParentLink, ParentLink.student_user_id == User.id)
        .where(ParentLink.parent_user_id == parent.id, User.id == student_id, User.role == UserRole.student)
    )
    if not student:
        raise NotFoundError(code="CHILD_NOT_FOUND", message="مش لاقيين الطالب ده")
    return student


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
