"""Admin: Zoom connection status and the recordings picker for lesson videos (Phase R2)."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query

from app.api.deps import require_admin
from app.core.rate_limit import ZOOM_ADMIN_PER_USER, rate_limiter
from app.models.identity import User
from app.schemas.lesson_video import ZoomMatchIn, ZoomRecordingOut, ZoomStatusOut
from app.services import lesson_video as svc

router = APIRouter(prefix="/admin/zoom", tags=["admin:zoom"])


@router.get("/status", response_model=ZoomStatusOut)
def zoom_status(_: User = Depends(require_admin)):
    """«Zoom متوصل / مش متوصل»: whether the server has the three ZOOM_* values (no call to Zoom)."""
    return svc.status_out(test=False)


@router.post("/test", response_model=ZoomStatusOut)
def zoom_test(admin: User = Depends(require_admin)):
    rate_limiter.hit(f"zoom-admin:{admin.id}", *ZOOM_ADMIN_PER_USER)
    return svc.status_out(test=True)


@router.get("/recordings", response_model=list[ZoomRecordingOut])
def zoom_recordings(
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    q: str | None = Query(default=None, max_length=100),
    admin: User = Depends(require_admin),
):
    rate_limiter.hit(f"zoom-admin:{admin.id}", *ZOOM_ADMIN_PER_USER)
    return svc.recordings(date_from, date_to, q)


@router.post("/match", response_model=ZoomRecordingOut)
def zoom_match(payload: ZoomMatchIn, admin: User = Depends(require_admin)):
    """A pasted Zoom share / play link → the cloud recording it points at."""
    rate_limiter.hit(f"zoom-admin:{admin.id}", *ZOOM_ADMIN_PER_USER)
    return svc.match(payload.url)
