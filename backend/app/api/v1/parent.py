"""The parent portal (SPEC §12): read-only, strictly scoped to linked children."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_parent
from app.core.rate_limit import LOGIN_PER_IP, rate_limiter
from app.db.session import get_db
from app.models.identity import User
from app.models.parents import ParentProfile
from app.schemas.group_reports import MonthlyReportOut
from app.schemas.parents import ChildOut, ParentAddChildIn, ParentChildOverview, ParentLoginIn, ParentMeOut
from app.services import parent_auth, parent_portal
from app.services import parents as svc
from app.services.auth_service import (
    PARENT_REFRESH_COOKIE,
    clear_parent_cookies,
    issue_session,
    revoke_session_by_refresh,
    rotate_session,
    set_parent_cookies,
)

router = APIRouter(prefix="/parent", tags=["parent"])


def _me(db: Session, parent: User) -> ParentMeOut:
    relation = db.scalar(select(ParentProfile.relation).where(ParentProfile.user_id == parent.id)) or ""
    return ParentMeOut(full_name=parent.full_name, relation=relation)


# ------------------------------------------------------------------------------- session ----

@router.post("/auth/login", response_model=ParentMeOut)
def parent_login(payload: ParentLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """The child's code + the parent's phone (SPEC §16 D11). One generic error for every failure."""
    parent = parent_auth.login(db, request, payload.student_code, payload.phone)
    set_parent_cookies(response, issue_session(db, parent, request, remember=True))
    return _me(db, parent)


@router.post("/auth/refresh", response_model=ParentMeOut)
def parent_refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    from fastapi.responses import JSONResponse

    from app.core.csrf import verify_csrf
    from app.models.identity import UserRole

    verify_csrf(request)
    raw = request.cookies.get(PARENT_REFRESH_COOKIE)
    result = rotate_session(db, raw, request) if raw else None
    if not result or result.user.role != UserRole.parent:
        ended = JSONResponse(status_code=401, content={"error": {"code": "NO_SESSION", "message": "سجّل الدخول تاني", "details": {}}})
        clear_parent_cookies(ended)
        return ended
    set_parent_cookies(response, result)
    return _me(db, result.user)


@router.post("/auth/logout", status_code=204)
def parent_logout(request: Request, response: Response, db: Session = Depends(get_db)) -> None:
    from app.core.csrf import verify_csrf

    raw = request.cookies.get(PARENT_REFRESH_COOKIE)
    if raw:
        verify_csrf(request)
        revoke_session_by_refresh(db, raw)
    clear_parent_cookies(response)


@router.get("/me", response_model=ParentMeOut)
def parent_me(parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    return _me(db, parent)


# ------------------------------------------------------------------------------ children ----

@router.get("/children", response_model=list[ChildOut])
def my_children(parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    return [ChildOut(id=c.id, full_name=c.full_name) for c in svc.children_of(db, parent)]


@router.post("/children", response_model=list[ChildOut])
def add_child(payload: ParentAddChildIn, request: Request, parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    """«+ ابن تاني» (SPEC §16 D12): only a child whose guardian phone is this parent's phone."""
    ip = request.client.host if request.client else "unknown"
    rate_limiter.hit(f"parent-add-child:ip:{ip}", *LOGIN_PER_IP)
    parent_auth.add_child(db, parent, payload.student_code, request)
    return [ChildOut(id=c.id, full_name=c.full_name) for c in svc.children_of(db, parent)]


@router.get("/overview", response_model=ParentChildOverview)
def child_overview(child_id: int | None = None, parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    """Design Parent-Portal: one child's screen, and the list of children for the switcher, in one
    request. Without child_id: the first child. 404 unless the child is linked to this parent."""
    return parent_portal.child_overview(db, parent, child_id)


def _child_report(db: Session, parent: User, child_id: int, month: str | None):
    from app.services import monthly_report

    child = svc.child_of(db, parent, child_id)  # 404 unless linked to this parent
    report = monthly_report.student_report(db, parent.academy_id, child, month)
    monthly_report.mark_opened(db, parent, child, report.month)
    return report


@router.get("/report", response_model=MonthlyReportOut)
def child_report(child_id: int, month: str | None = None, parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    """التقارير tab: one child's month (marks it opened for the admin's "اتفتح")."""
    return _child_report(db, parent, child_id, month)


@router.get("/report.pdf")
def child_report_pdf(child_id: int, month: str | None = None, parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    from app.services import group_reports, pdf_report, settings_svc

    report = _child_report(db, parent, child_id, month)
    content = pdf_report.build_monthly_report_pdf(
        report, academy_name=settings_svc.get_settings(db, parent.academy_id).display_name, month_label=group_reports.month_label(report.month),
    )
    return Response(content=content, media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename=report-{report.month}.pdf"})
