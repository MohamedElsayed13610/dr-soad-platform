"""Parent portal login (SPEC §16 D11–D12, Phase R4): the child's code + the parent's own phone.

There is no secret in this login, so the guards are the point (SECURITY.md «بوابة ولي الأمر»):

- One generic answer (401) for every failure, whether the code exists or not, the phone is wrong,
  the student has no guardian phone, or the portal is off for that student; failures are padded to
  the same minimum time.
- 5 failures per IP, per phone and per student code lock that key for 15 minutes (429).
- Every attempt is audited, with the phone's last digits only.
- A parent sees only linked children whose guardian phone is their phone and whose portal is on
  (services/parents.py); adding a child follows the same rule.
"""
from __future__ import annotations

import time

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, UnauthorizedError, ValidationAppError
from app.core.phone import normalize_phone
from app.core.rate_limit import rate_limiter
from app.core.search import normalize_search_text
from app.core.security import generate_password, hash_password
from app.core.time import utcnow
from app.db.scope import get_default_academy_id
from app.models.identity import StudentProfile, User, UserRole
from app.models.parents import ParentLink, ParentProfile
from app.services.audit import record_audit

GENERIC_MESSAGE = "البيانات مش مطابقة. راجع كود ابنك ورقم موبايلك المتسجل عند د. سعاد."
LOCKED_MESSAGE = "جربت كتير. جرّب تاني بعد 15 دقيقة، أو كلّم د. سعاد."
# The add-child sheet's own words (design v2 Parent): the parent is signed in, so a clear answer
# tells them nothing about other families.
ADD_CHILD_MESSAGE = "الكود ده مش مربوط برقمك. كلّم د. سعاد لو فيه غلط."
ALREADY_ADDED_MESSAGE = "الابن ده مضاف عندك فعلاً."
# (limit, window seconds): failures per key before it is locked for the rest of the window.
FAILURES = (5, 15 * 60.0)
# Every attempt from one IP, failures or not, so a script can't hammer the lookup.
ATTEMPTS_PER_IP = (20, 60.0)
# A failed login never answers sooner than this (the code-exists and code-missing paths differ by
# a query or two; this hides that).
FAILURE_FLOOR_SECONDS = 0.25


def portal_open(profile: StudentProfile | None) -> str | None:
    """The guardian phone a parent must match, or None when the portal is closed for this student
    (switched off, or no valid guardian phone)."""
    if profile is None or not profile.parent_portal_enabled:
        return None
    return normalize_phone(profile.guardian_phone)


def _student_by_code(db: Session, academy_id: int, code: str) -> tuple[User, StudentProfile] | None:
    row = db.execute(
        select(User, StudentProfile).join(StudentProfile, StudentProfile.user_id == User.id)
        .where(User.academy_id == academy_id, User.role == UserRole.student, func.upper(User.student_code) == code)
    ).first()
    return (row[0], row[1]) if row else None


def _tail(phone: str | None) -> str:
    return f"…{phone[-3:]}" if phone and len(phone) >= 3 else "-"


def _keys(ip: str, phone: str | None, raw_phone: str, code: str) -> list[str]:
    phone_key = phone or "".join(ch for ch in raw_phone if ch.isalnum())[:20] or "-"
    return [f"parent-login:ip:{ip}", f"parent-login:phone:{phone_key}", f"parent-login:code:{code or '-'}"]


def login(db: Session, request: Request, student_code: str, raw_phone: str) -> User:
    started = time.monotonic()
    ip = request.client.host if request.client else "unknown"
    code = student_code.strip().upper()[:32]
    phone = normalize_phone(raw_phone)
    keys = _keys(ip, phone, raw_phone, code)
    academy_id = get_default_academy_id(db)

    rate_limiter.hit(f"parent-login:attempts:{ip}", *ATTEMPTS_PER_IP)
    for key in keys:
        rate_limiter.check_blocked(key, FAILURES[0], code="PARENT_LOGIN_LOCKED", message=LOCKED_MESSAGE)

    found = _student_by_code(db, academy_id, code) if code else None
    student = found[0] if found else None
    expected = portal_open(found[1]) if found and found[0].is_active else None
    if student is None or expected is None or phone is None or phone != expected:
        reason = "unknown_code" if student is None else "portal_closed" if expected is None else "phone_mismatch"
        for key in keys:
            rate_limiter.count(key, FAILURES[1])
        record_audit(
            db, academy_id=academy_id, actor=None, action="parent.login_failed", entity_type="user",
            entity_id=str(student.id) if student else "-", summary={"student_code": code, "phone": _tail(phone), "reason": reason},
            request=request,
        )
        db.commit()
        wait = FAILURE_FLOOR_SECONDS - (time.monotonic() - started)
        if wait > 0:
            time.sleep(wait)
        raise UnauthorizedError(code="PARENT_LOGIN_FAILED", message=GENERIC_MESSAGE)

    parent = _find_or_create_parent(db, academy_id, phone, found[1], student)
    for key in keys[1:]:  # the IP's count stays: one family succeeding doesn't clear a guesser's
        rate_limiter.reset(key)
    record_audit(
        db, academy_id=academy_id, actor=parent, action="parent.login", entity_type="user", entity_id=str(student.id),
        summary={"student_code": code, "phone": _tail(phone)}, request=request,
    )
    db.commit()
    return parent


def _find_or_create_parent(db: Session, academy_id: int, phone: str, profile: StudentProfile, student: User) -> User:
    row = db.execute(
        select(User, ParentProfile).join(ParentProfile, ParentProfile.user_id == User.id).where(ParentProfile.phone == phone)
    ).first()
    if row:
        parent = row[0]
        if parent.academy_id != academy_id:
            raise UnauthorizedError(code="PARENT_LOGIN_FAILED", message=GENERIC_MESSAGE)
        # The old login's leftovers: a switched-off account comes back, no password change asked.
        parent.is_active = True
        parent.must_change_password = False
        if profile.guardian_relation and not row[1].relation:
            row[1].relation = profile.guardian_relation.strip()[:40]
    else:
        name = (profile.guardian_name or "").strip() or f"ولي أمر {student.full_name}"
        parent = User(
            academy_id=academy_id, role=UserRole.parent, full_name=name[:120], full_name_search=normalize_search_text(name),
            # Never used: this login has no password. A random one keeps the column's rule.
            password_hash=hash_password(generate_password()), must_change_password=False,
        )
        db.add(parent)
        db.flush()
        db.add(ParentProfile(user_id=parent.id, phone=phone, relation=(profile.guardian_relation or "").strip()[:40]))
    parent.last_login_at = utcnow()
    _link(db, parent.id, student.id)
    return parent


def _link(db: Session, parent_id: int, student_id: int) -> bool:
    if db.scalar(select(ParentLink.id).where(ParentLink.parent_user_id == parent_id, ParentLink.student_user_id == student_id)):
        return False
    db.add(ParentLink(parent_user_id=parent_id, student_user_id=student_id))
    db.flush()
    return True


def add_child(db: Session, parent: User, student_code: str, request: Request) -> None:
    """«+ ابن تاني»: link another child only if that child's guardian phone is this parent's phone
    (and the portal is on for them). A child this parent already sees answers 409 (the sheet says
    «الابن ده مضاف عندك فعلاً.»); a link the parent can't see (switch off) counts as a mismatch."""
    key = f"parent-add-child:{parent.id}"
    rate_limiter.check_blocked(key, FAILURES[0], code="PARENT_LOGIN_LOCKED", message=LOCKED_MESSAGE)
    code = student_code.strip().upper()[:32]
    mine = db.scalar(select(ParentProfile.phone).where(ParentProfile.user_id == parent.id))
    found = _student_by_code(db, parent.academy_id, code) if code else None
    expected = portal_open(found[1]) if found and found[0].is_active else None
    if found and expected is not None and expected == mine and db.scalar(
        select(ParentLink.id).where(ParentLink.parent_user_id == parent.id, ParentLink.student_user_id == found[0].id)
    ):
        raise ConflictError(code="CHILD_ALREADY_ADDED", message=ALREADY_ADDED_MESSAGE)
    if not found or expected is None or not mine or expected != mine:
        rate_limiter.count(key, FAILURES[1])
        record_audit(
            db, academy_id=parent.academy_id, actor=parent, action="parent.add_child_failed", entity_type="user",
            entity_id=str(found[0].id) if found else "-", summary={"student_code": code}, request=request,
        )
        db.commit()
        raise ValidationAppError(code="CHILD_NOT_MATCHED", message=ADD_CHILD_MESSAGE)
    _link(db, parent.id, found[0].id)
    record_audit(
        db, academy_id=parent.academy_id, actor=parent, action="parent.add_child", entity_type="user",
        entity_id=str(found[0].id), summary={"student_code": code}, request=request,
    )
    db.commit()
