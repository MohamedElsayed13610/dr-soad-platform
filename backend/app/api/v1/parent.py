"""The parent portal (SPEC §12): read-only, strictly scoped to linked children."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import require_parent
from app.db.session import get_db
from app.models.identity import User
from app.schemas.group_reports import MonthlyReportOut
from app.schemas.parents import ParentChildOverview
from app.services import parent_portal
from app.services import parents as svc

router = APIRouter(prefix="/parent", tags=["parent"])


class ChildOut(BaseModel):
    id: int
    full_name: str


@router.get("/children", response_model=list[ChildOut])
def my_children(parent: User = Depends(require_parent), db: Session = Depends(get_db)):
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
