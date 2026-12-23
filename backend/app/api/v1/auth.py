from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.csrf import verify_csrf
from app.core.errors import UnauthorizedError, ValidationAppError
from app.core.rate_limit import (
    CHANGE_PASSWORD_PER_USER,
    LOGIN_FAILURES_PER_IDENTIFIER_IP,
    LOGIN_PER_IDENTIFIER,
    LOGIN_PER_IP,
    rate_limiter,
)
from app.core.security import hash_password, verify_password
from app.db.session import get_db
from app.models.identity import User, UserRole
from app.db.scope import get_default_academy_id
from app.schemas.auth import ChangePasswordRequest, LoginRequest, LoginResponse, MeOut
from app.services.audit import record_audit
from app.services.auth_service import (
    REFRESH_COOKIE,
    authenticate,
    clear_auth_cookies,
    issue_session,
    revoke_all_sessions,
    revoke_session_by_refresh,
    rotate_session,
    session_remember,
    set_auth_cookies,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _me_out(user: User) -> MeOut:
    profile = user.student_profile
    return MeOut(
        id=user.id,
        role=user.role.value,
        full_name=user.full_name,
        student_code=user.student_code,
        email=user.email,
        grade_level=profile.grade_level.value if profile and profile.grade_level else None,
        must_change_password=user.must_change_password,
        is_primary_admin=(user.admin_profile.is_primary if user.role == UserRole.admin and user.admin_profile else None),
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> LoginResponse:
    ip = request.client.host if request.client else "unknown"
    identifier = payload.identifier.strip().lower()
    rate_limiter.hit(f"login:ip:{ip}", *LOGIN_PER_IP)
    rate_limiter.hit(f"login:id:{identifier}", *LOGIN_PER_IDENTIFIER)
    # Too many wrong passwords for this identifier from this IP → that pair waits (no account lock).
    failures_key = f"login:fail:{identifier}:{ip}"
    rate_limiter.check_blocked(
        failures_key, LOGIN_FAILURES_PER_IDENTIFIER_IP[0],
        code="LOGIN_TEMPORARILY_BLOCKED", message="محاولات دخول غلط كتير. استنى شوية وجرّب تاني.",
    )

    result = authenticate(db, payload.identifier, payload.password)
    academy_id = get_default_academy_id(db)
    if result.user is None:
        rate_limiter.count(failures_key, LOGIN_FAILURES_PER_IDENTIFIER_IP[1])
        record_audit(
            db, academy_id=academy_id, actor=None, action="auth.login_failed", entity_type="user", entity_id="-",
            summary={"identifier": identifier[:64], "reason": result.failure, "locked_now": result.locked_now}, request=request,
        )
        db.commit()
        raise UnauthorizedError(code="INVALID_CREDENTIALS", message="بيانات الدخول مش صح")

    user = result.user
    rate_limiter.reset(failures_key)
    record_audit(db, academy_id=academy_id, actor=user, action="auth.login", entity_type="user", entity_id=str(user.id), request=request)
    tokens = issue_session(db, user, request, payload.remember)
    set_auth_cookies(response, tokens)
    return LoginResponse(user=_me_out(user), must_change_password=user.must_change_password)


def _session_ended(code: str, message: str) -> JSONResponse:
    """A 401 that also clears every auth cookie. Built by hand rather than raised: cookies set on the
    injected Response are discarded when an exception is raised, so a raised 401 would leave the
    long-lived access cookie behind and the route guard would keep treating the user as signed in."""
    response = JSONResponse(status_code=401, content={"error": {"code": code, "message": message, "details": {}}})
    clear_auth_cookies(response)
    return response


@router.post("/refresh", response_model=LoginResponse)
def refresh(request: Request, response: Response, db: Session = Depends(get_db)) -> LoginResponse | JSONResponse:
    verify_csrf(request)
    raw_refresh = request.cookies.get(REFRESH_COOKIE)
    if not raw_refresh:
        return _session_ended("NO_SESSION", "لازم تسجيل الدخول الأول")
    result = rotate_session(db, raw_refresh, request)
    if not result:
        return _session_ended("SESSION_EXPIRED", "انتهت الجلسة، سجل الدخول من جديد")
    if result.user.role == UserRole.parent:
        # A session from the old parent login (phone + password): parents now sign in on their own
        # page (Phase R4), so it ends here instead of being renewed.
        revoke_all_sessions(db, result.user.id)
        return _session_ended("NO_SESSION", "لازم تسجيل الدخول الأول")
    # The session row's own `remember` flag (copied forward on every rotation from the original
    # login) decides whether the refresh cookie stays a browser-session cookie.
    set_auth_cookies(response, result)
    return LoginResponse(user=_me_out(result.user), must_change_password=result.user.must_change_password)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> None:
    raw_refresh = request.cookies.get(REFRESH_COOKIE)
    if raw_refresh:
        # A cross-site form must not be able to end someone's session (SECURITY.md B9).
        verify_csrf(request)
        revoke_session_by_refresh(db, raw_refresh)
    clear_auth_cookies(response)


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(get_current_user)) -> MeOut:
    return _me_out(user)


@router.post("/change-password", response_model=LoginResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LoginResponse:
    # Every attempt counts, so a stolen session can't brute-force the current password (SECURITY.md B1).
    rate_limiter.hit(f"pwchange:{user.id}", *CHANGE_PASSWORD_PER_USER)
    valid, _ = verify_password(payload.current_password, user.password_hash)
    if not valid:
        record_audit(db, academy_id=get_default_academy_id(db), actor=user, action="auth.change_password_failed", entity_type="user", entity_id=str(user.id), request=request)
        db.commit()
        raise ValidationAppError(code="WRONG_CURRENT_PASSWORD", message="الباسورد الحالي مش صح")
    if payload.new_password == payload.current_password:
        raise ValidationAppError(code="SAME_PASSWORD", message="اختر كلمة مرور مختلفة عن الحالية")
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    # Never record the password value itself, only that a change happened (Scope A #8).
    record_audit(db, academy_id=get_default_academy_id(db), actor=user, action="auth.change_password", entity_type="user", entity_id=str(user.id), request=request)
    db.commit()
    # Revoke every other device's session, then issue a fresh one for *this* device/browser so
    # changing the password doesn't immediately log the user back out of the device they're using.
    # Keep this device's "remember me" choice: a browser-session login must not become a 30-day one.
    remember = session_remember(db, request.cookies.get(REFRESH_COOKIE))
    revoke_all_sessions(db, user.id)
    set_auth_cookies(response, issue_session(db, user, request, remember))
    return LoginResponse(user=_me_out(user), must_change_password=False)
