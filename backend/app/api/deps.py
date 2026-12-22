from __future__ import annotations

from fastapi import Depends, Request
from jwt import InvalidTokenError
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.csrf import verify_csrf
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db.scope import get_default_academy_id
from app.db.session import get_db
from app.models.identity import AuthSession, User, UserRole
from app.services.auth_service import ACCESS_COOKIE, session_row_is_live


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    verify_csrf(request)
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise UnauthorizedError(code="NO_SESSION", message="يجب تسجيل الدخول")
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
        session_id = str(payload["sid"])
    except (InvalidTokenError, KeyError, ValueError):
        raise UnauthorizedError(code="INVALID_TOKEN", message="جلسة الدخول غير صالحة")
    # The user and their session in one query (every authenticated request runs this).
    row = db.execute(
        select(User, AuthSession.revoked_at, AuthSession.rotated_at, AuthSession.expires_at)
        .outerjoin(AuthSession, and_(AuthSession.id == session_id, AuthSession.user_id == User.id))
        .where(User.id == user_id)
    ).first()
    user = row[0] if row else None
    if not user or not user.is_active:
        raise UnauthorizedError(code="NO_SESSION", message="يجب تسجيل الدخول")
    # Logout, password change/reset and deactivation revoke the session; its access token must stop
    # working at once, not after its 15 minutes (SECURITY.md B3).
    if not session_row_is_live(row[1], row[2], row[3]):
        raise UnauthorizedError(code="SESSION_REVOKED", message="انتهت الجلسة، سجل الدخول من جديد")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != UserRole.admin:
        raise ForbiddenError(code="ADMIN_REQUIRED", message="هذه الصفحة للإدارة فقط")
    return user


def require_primary_admin(user: User = Depends(require_admin)) -> User:
    if not (user.admin_profile and user.admin_profile.is_primary):
        raise ForbiddenError(code="PRIMARY_ADMIN_REQUIRED", message="هذا الإجراء متاح للأدمن الرئيسي فقط")
    return user


def require_student(user: User = Depends(get_current_user)) -> User:
    if user.role != UserRole.student:
        raise ForbiddenError(code="STUDENT_REQUIRED", message="هذه الصفحة للطلاب فقط")
    return user


def require_parent(user: User = Depends(get_current_user)) -> User:
    """SPEC §12: parents read only, and must replace the generated code before anything else
    (/auth/me and /auth/change-password stay open to them)."""
    if user.role != UserRole.parent:
        raise ForbiddenError(code="PARENT_REQUIRED", message="الصفحة دي لأولياء الأمور بس")
    if user.must_change_password:
        raise ForbiddenError(code="PASSWORD_CHANGE_REQUIRED", message="غيّر الباسورد الأول")
    return user


def current_academy_id(db: Session = Depends(get_db)) -> int:
    return get_default_academy_id(db)
