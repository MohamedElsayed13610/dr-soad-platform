"""Login, refresh-token rotation, and cookie handling (ARCHITECTURE.md §9, A10).

Cookies:
  access_token  — HttpOnly, Secure, SameSite=Lax, Path=/,                lifetime = ACCESS_TOKEN_EXPIRE_MINUTES
  refresh_token — HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth,     lifetime = student 30d / admin 12h (A10)
  csrf_token    — Secure, SameSite=Lax, Path=/ (NOT HttpOnly — the frontend reads it and echoes it
                  back as X-CSRF-Token, the double-submit pattern in core/csrf.py)
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    hash_password,
    hash_refresh_token,
    new_csrf_token,
    new_refresh_token,
    verify_password,
)
from app.core.time import utcnow
from app.models.identity import AuthSession, User, UserRole

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"
CSRF_COOKIE = "csrf_token"
REFRESH_COOKIE_PATH = f"{settings.api_prefix}/auth"
# Parents have their own cookies (Phase R4.4): a parent session never travels as the student/admin
# one and reaches only /parent/* (api/deps.py), and both can live side by side on a family computer.
PARENT_ACCESS_COOKIE = "parent_access_token"
PARENT_REFRESH_COOKIE = "parent_refresh_token"
PARENT_REFRESH_COOKIE_PATH = f"{settings.api_prefix}/parent/auth"
PARENT_SESSION_DAYS = 7

# Account-wide lockout. Per (identifier, IP) failures are limited much sooner in the login route
# (rate_limit.LOGIN_FAILURES_PER_IDENTIFIER_IP), so one attacker can't cheaply lock a student out
# for everyone (SECURITY.md B2).
MAX_FAILED_LOGINS = 20
LOCKOUT_MINUTES = 15

_TIMING_DUMMY_HASH: str | None = None


def _burn_password_check(password: str) -> None:
    """Runs one argon2 verify so unknown and locked accounts take as long as real ones (SECURITY.md B2)."""
    global _TIMING_DUMMY_HASH
    if _TIMING_DUMMY_HASH is None:
        _TIMING_DUMMY_HASH = hash_password("timing-dummy-password-not-a-real-account")
    verify_password(password, _TIMING_DUMMY_HASH)


@dataclass(frozen=True)
class LoginResult:
    user: User | None
    # "unknown" | "locked" | "wrong_password" | "inactive" | None on success
    failure: str | None = None
    locked_now: bool = False

# Two tabs whose access tokens expire together both POST /auth/refresh with the same refresh
# cookie; whichever lands second presents a token the first one *just* rotated. Within this window
# that is treated as a concurrent refresh, not token theft, so the family is not revoked.
REFRESH_REUSE_GRACE_SECONDS = 30


@dataclass(frozen=True)
class SessionTokens:
    user: User
    access_token: str
    # None means a grace-window reuse: no new refresh token is minted, and the browser keeps the
    # refresh cookie the winning (first) refresh already set.
    refresh_token: str | None
    csrf_token: str
    remember: bool
    # When the refresh session (and so the whole login) ends server-side.
    expires_at: datetime


def find_user_by_identifier(db: Session, identifier: str) -> User | None:
    """Email (admins) or student code (students). Parents no longer log in here: they have their
    own page with the child's code + their phone (services/parent_auth.py, Phase R4)."""
    identifier = identifier.strip()
    if "@" in identifier:
        return db.scalar(select(User).where(func.lower(User.email) == identifier.lower()))
    return db.scalar(select(User).where(func.upper(User.student_code) == identifier.upper()))


def authenticate(db: Session, identifier: str, password: str) -> LoginResult:
    user = find_user_by_identifier(db, identifier)
    if not user or user.role == UserRole.parent:
        _burn_password_check(password)
        return LoginResult(None, "unknown")
    if user.locked_until and user.locked_until > utcnow():
        _burn_password_check(password)
        return LoginResult(None, "locked")
    valid, needs_rehash = verify_password(password, user.password_hash)
    if not valid:
        user.failed_login_count = (user.failed_login_count or 0) + 1
        locked_now = user.failed_login_count >= MAX_FAILED_LOGINS
        if locked_now:
            user.locked_until = utcnow() + timedelta(minutes=LOCKOUT_MINUTES)
            user.failed_login_count = 0
        db.commit()
        return LoginResult(None, "wrong_password", locked_now=locked_now)
    if not user.is_active:
        return LoginResult(None, "inactive")
    if needs_rehash:
        user.password_hash = hash_password(password)
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = utcnow()
    db.commit()
    return LoginResult(user)


def session_remember(db: Session, raw_refresh: str | None) -> bool:
    """The `remember` flag of the session behind this refresh cookie (False if none)."""
    if not raw_refresh:
        return False
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == hash_refresh_token(raw_refresh)))
    return bool(session and session.remember)


def session_is_live(db: Session, session_id: str, user_id: int) -> bool:
    """An access token's `sid` still names an unrevoked, unexpired session of that user."""
    row = db.execute(
        select(AuthSession.revoked_at, AuthSession.rotated_at, AuthSession.expires_at)
        .where(AuthSession.id == session_id, AuthSession.user_id == user_id)
    ).first()
    if row is None:
        return False
    return session_row_is_live(*row)


def session_row_is_live(revoked_at: datetime | None, rotated_at: datetime | None, expires_at: datetime | None) -> bool:
    if expires_at is None:  # no such session (outer join found nothing)
        return False
    # A rotated session is "revoked" only because a successor replaced it; its last access token
    # stays valid until it expires (<= 15 min). An explicit revoke (logout, password change, reset,
    # deactivation) has no rotated_at and ends the token at once.
    if revoked_at is not None and rotated_at is None:
        return False
    return expires_at > utcnow()


def _refresh_lifetime(user: User, remember: bool) -> timedelta:
    if user.role == UserRole.parent:
        return timedelta(days=PARENT_SESSION_DAYS)
    if user.role == UserRole.admin:
        return timedelta(hours=settings.admin_refresh_token_hours)
    if remember:
        return timedelta(days=settings.student_refresh_token_days)
    return timedelta(hours=12)  # browser-session-ish fallback when "remember" is off (A10)


def issue_session(db: Session, user: User, request: Request, remember: bool) -> SessionTokens:
    """Creates a new refresh-token family and returns its tokens."""
    session_id = str(uuid.uuid4())
    raw_refresh = new_refresh_token()
    session = AuthSession(
        id=session_id,
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(raw_refresh),
        family_id=session_id,
        expires_at=utcnow() + _refresh_lifetime(user, remember),
        remember=remember,
        ip=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent", "")[:255],
    )
    db.add(session)
    db.commit()
    access = create_access_token(str(user.id), user.role.value, session_id)
    csrf = new_csrf_token()
    return SessionTokens(user, access, raw_refresh, csrf, remember, session.expires_at)


def _grace_reuse(db: Session, session: AuthSession) -> SessionTokens | None:
    """A token rotated less than REFRESH_REUSE_GRACE_SECONDS ago gets a fresh access token for the
    family's current (successor) session. It never mints another refresh token, so a stolen token
    replayed inside the window still can't extend the session past the next access-token expiry."""
    if session.rotated_at is None or utcnow() - session.rotated_at > timedelta(seconds=REFRESH_REUSE_GRACE_SECONDS):
        return None
    successor = db.scalar(
        select(AuthSession)
        .where(AuthSession.family_id == session.family_id, AuthSession.revoked_at.is_(None))
        .order_by(AuthSession.created_at.desc())
    )
    if not successor or successor.expires_at < utcnow():
        return None
    user = db.get(User, successor.user_id)
    if not user or not user.is_active:
        return None
    successor.last_used_at = utcnow()
    db.commit()
    access = create_access_token(str(user.id), user.role.value, successor.id)
    return SessionTokens(user, access, None, new_csrf_token(), successor.remember, successor.expires_at)


def rotate_session(db: Session, raw_refresh: str, request: Request) -> SessionTokens | None:
    """Verifies + rotates a refresh token. Reuse of an already-rotated token revokes the family,
    except within the short concurrent-refresh grace window (see _grace_reuse)."""
    token_hash = hash_refresh_token(raw_refresh)
    # FOR UPDATE: two concurrent refreshes with the same token serialize here, so the second one
    # sees the first one's rotation (and takes the grace path) instead of both rotating it.
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == token_hash).with_for_update())
    if not session:
        return None
    if session.revoked_at is not None:
        reused = _grace_reuse(db, session)
        if reused:
            return reused
        # Reuse of a revoked/rotated token → revoke the whole family (possible token theft).
        for row in db.scalars(select(AuthSession).where(AuthSession.family_id == session.family_id)).all():
            row.revoked_at = utcnow()
            row.rotated_at = None  # explicit revoke: the family's access tokens die now too
        reuser = db.get(User, session.user_id)
        if reuser is not None:
            from app.services.audit import record_audit

            record_audit(db, academy_id=reuser.academy_id, actor=reuser, action="auth.refresh_reuse", entity_type="user",
                         entity_id=str(reuser.id), summary={"family": session.family_id[:8]}, request=request)
        db.commit()
        return None
    if session.expires_at < utcnow():
        return None

    user = db.get(User, session.user_id)
    if not user or not user.is_active:
        return None

    session.revoked_at = utcnow()
    session.rotated_at = utcnow()

    new_raw_refresh = new_refresh_token()
    new_session = AuthSession(
        id=str(uuid.uuid4()),
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(new_raw_refresh),
        family_id=session.family_id,
        expires_at=session.expires_at,
        remember=session.remember,
        ip=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent", "")[:255],
        last_used_at=utcnow(),
    )
    db.add(new_session)
    db.commit()

    access = create_access_token(str(user.id), user.role.value, new_session.id)
    csrf = new_csrf_token()
    return SessionTokens(user, access, new_raw_refresh, csrf, new_session.remember, new_session.expires_at)


def revoke_session_by_refresh(db: Session, raw_refresh: str) -> None:
    token_hash = hash_refresh_token(raw_refresh)
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_token_hash == token_hash))
    if session is None:
        return
    # Logout ends the whole login: the current session and the rotated predecessors whose access
    # tokens could still be inside their 15 minutes.
    for row in db.scalars(select(AuthSession).where(AuthSession.family_id == session.family_id)).all():
        if row.revoked_at is None:
            row.revoked_at = utcnow()
        row.rotated_at = None
    db.commit()


def revoke_all_sessions(db: Session, user_id: int, *, commit: bool = True) -> None:
    for row in db.scalars(
        select(AuthSession).where(
            AuthSession.user_id == user_id,
            or_(AuthSession.revoked_at.is_(None), AuthSession.rotated_at.isnot(None)),
        )
    ).all():
        if row.revoked_at is None:
            row.revoked_at = utcnow()
        row.rotated_at = None
    if commit:
        db.commit()


def set_auth_cookies(response: Response, tokens: SessionTokens) -> None:
    secure = settings.is_production
    # The JWT inside still expires after ACCESS_TOKEN_EXPIRE_MINUTES and the backend rejects it
    # after that; only the *cookie* lives as long as the refresh session. That keeps the role
    # visible to the frontend route guard (proxy.ts reads it for routing only, never trusts it)
    # between a JWT expiry and api.ts's next refresh, instead of bouncing to /login. "remember"
    # off → a browser-session cookie, same as the refresh cookie below.
    session_seconds = max(0, int((tokens.expires_at - utcnow()).total_seconds()))
    response.set_cookie(
        ACCESS_COOKIE, tokens.access_token, max_age=session_seconds if tokens.remember else None,
        httponly=True, secure=secure, samesite="lax", path="/",
    )
    # "remember" off → no max_age, so the cookie is a browser-session cookie (A10). The refresh
    # token itself still expires server-side per _refresh_lifetime() regardless of this cookie.
    # refresh_token=None (grace-window reuse) leaves the browser's current refresh cookie untouched.
    if tokens.refresh_token is not None:
        response.set_cookie(
            REFRESH_COOKIE, tokens.refresh_token,
            max_age=settings.student_refresh_token_days * 24 * 3600 if tokens.remember else None,
            httponly=True, secure=secure, samesite="lax", path=REFRESH_COOKIE_PATH,
        )
    response.set_cookie(
        CSRF_COOKIE, tokens.csrf_token, max_age=settings.student_refresh_token_days * 24 * 3600,
        httponly=False, secure=secure, samesite="lax", path="/",
    )


def set_parent_cookies(response: Response, tokens: SessionTokens) -> None:
    """The parent's own cookies: 7 days, the refresh one only sent to /parent/auth. The CSRF cookie
    is the shared double-submit one (it binds to no session)."""
    secure = settings.is_production
    session_seconds = max(0, int((tokens.expires_at - utcnow()).total_seconds()))
    response.set_cookie(
        PARENT_ACCESS_COOKIE, tokens.access_token, max_age=session_seconds, httponly=True, secure=secure, samesite="lax", path="/",
    )
    if tokens.refresh_token is not None:
        response.set_cookie(
            PARENT_REFRESH_COOKIE, tokens.refresh_token, max_age=PARENT_SESSION_DAYS * 24 * 3600,
            httponly=True, secure=secure, samesite="lax", path=PARENT_REFRESH_COOKIE_PATH,
        )
    response.set_cookie(
        CSRF_COOKIE, tokens.csrf_token, max_age=settings.student_refresh_token_days * 24 * 3600,
        httponly=False, secure=secure, samesite="lax", path="/",
    )


def clear_parent_cookies(response: Response) -> None:
    """Ends only the parent's session in this browser; a student's or admin's stays (and so does
    the shared CSRF cookie they need)."""
    response.delete_cookie(PARENT_ACCESS_COOKIE, path="/")
    response.delete_cookie(PARENT_REFRESH_COOKIE, path=PARENT_REFRESH_COOKIE_PATH)


def clear_auth_cookies(response: Response) -> None:
    secure = settings.is_production
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_COOKIE_PATH)
    response.delete_cookie(CSRF_COOKIE, path="/")
