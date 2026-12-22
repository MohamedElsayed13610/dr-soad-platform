from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.v1 import (
    admin_announcements,
    admin_dashboard,
    admin_group_reports,
    admin_parents,
    admin_reports,
    admin_settings,
    auth,
    bank,
    courses,
    exams,
    files,
    groups,
    live_sessions,
    me_courses,
    me_dashboard,
    me_exams,
    me_analytics,
    me_mistakes,
    me_live,
    me_notifications,
    parent,
    points,
    public,
    students,
    zoom_admin,
    zoom_stream,
)
from app.db.session import get_db

router = APIRouter()
router.include_router(auth.router)
router.include_router(public.router)
router.include_router(students.router)
router.include_router(groups.router)
router.include_router(courses.router)
router.include_router(courses.sections_router)
router.include_router(courses.lessons_router)
router.include_router(courses.materials_router)
router.include_router(files.router)
router.include_router(me_courses.router)
router.include_router(live_sessions.router)
router.include_router(me_live.router)
router.include_router(me_live.page_router)
router.include_router(admin_parents.router)
router.include_router(admin_group_reports.router)
router.include_router(parent.router)
router.include_router(bank.router)
router.include_router(exams.router)
router.include_router(exams.questions_router)
router.include_router(exams.attempts_router)
router.include_router(me_exams.router)
router.include_router(me_mistakes.router)
router.include_router(me_analytics.router)
router.include_router(me_dashboard.router)
router.include_router(points.router)
router.include_router(me_notifications.router)
router.include_router(admin_announcements.router)
router.include_router(admin_reports.router)
router.include_router(admin_dashboard.router)
router.include_router(admin_settings.router)
router.include_router(zoom_admin.router)
# Async and apart from the rest: carries lesson video bytes (api/v1/zoom_stream.py).
router.include_router(zoom_stream.router)


@router.get("/health", tags=["health"])
def health(db: Session = Depends(get_db)) -> dict:
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:
        db_status = "error"
    # Active lesson video streams through this server (Zoom recordings, docs/DEPLOYMENT.md).
    return {"status": "ok", "service": "dr-soad-platform", "db": db_status, "streams_active": zoom_stream.slots.total}
