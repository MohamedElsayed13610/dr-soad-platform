"""Reports screen (design Admin-Reports): JSON for the screen and the same tables as Excel / PDF.
Assistants may use it (SPEC §12: reports)."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin
from app.core.errors import ValidationAppError
from app.db.session import get_db
from app.models.identity import User
from app.schemas.group_reports import ExamResultsOut, GroupAttendanceOut, GroupPerformanceOut, SubscriptionsOut
from app.services import group_reports as svc
from app.services import pdf_report, settings_svc

router = APIRouter(prefix="/admin/reports", tags=["admin:reports"])
Kind = Literal["performance", "attendance", "exam", "subscriptions"]


@router.get("/group-performance", response_model=GroupPerformanceOut)
def group_performance(group_id: int, month: str | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.group_performance(db, academy_id, group_id, month)


@router.get("/group-attendance", response_model=GroupAttendanceOut)
def group_attendance(group_id: int, month: str | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.group_attendance(db, academy_id, group_id, month)


@router.get("/exam-results", response_model=ExamResultsOut)
def exam_results(exam_id: int, group_id: int | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.exam_results(db, academy_id, exam_id, group_id)


@router.get("/subscriptions", response_model=SubscriptionsOut)
def subscriptions(month: str | None = None, group_id: int | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.subscriptions(db, academy_id, month, group_id)


def _table(db: Session, academy_id: int, kind: Kind, group_id: int | None, month: str | None, exam_id: int | None) -> svc.ReportTable:
    if kind in ("performance", "attendance") and not group_id:
        raise ValidationAppError(code="GROUP_REQUIRED", message="اختاري الجروب")
    if kind == "performance":
        return svc.performance_table(svc.group_performance(db, academy_id, group_id, month))  # type: ignore[arg-type]
    if kind == "attendance":
        return svc.attendance_table(svc.group_attendance(db, academy_id, group_id, month))  # type: ignore[arg-type]
    if kind == "exam":
        if not exam_id:
            raise ValidationAppError(code="EXAM_REQUIRED", message="اختاري الامتحان")
        return svc.exam_table(svc.exam_results(db, academy_id, exam_id, group_id))
    return svc.subscriptions_table(svc.subscriptions(db, academy_id, month, group_id))


def _filename(kind: str, ext: str) -> dict[str, str]:
    return {"Content-Disposition": f"attachment; filename=report-{kind}.{ext}"}


@router.get("/export.xlsx")
def export_xlsx(
    kind: Kind, group_id: int | None = None, month: str | None = None, exam_id: int | None = Query(default=None),
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    table = _table(db, academy_id, kind, group_id, month, exam_id)
    content = svc.table_xlsx(table, academy_name=settings_svc.get_settings(db, academy_id).display_name)
    return Response(content=content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers=_filename(kind, "xlsx"))


@router.get("/export.pdf")
def export_pdf(
    kind: Kind, group_id: int | None = None, month: str | None = None, exam_id: int | None = Query(default=None),
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    table = _table(db, academy_id, kind, group_id, month, exam_id)
    content = pdf_report.build_table_pdf(
        title=table.title, subtitle=table.subtitle, headers=table.headers, rows=table.rows,
        academy_name=settings_svc.get_settings(db, academy_id).display_name,
    )
    return Response(content=content, media_type="application/pdf", headers=_filename(kind, "pdf"))
