from __future__ import annotations

import hashlib

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.themes import DEFAULT_DISPLAY_NAME, DEFAULT_THEME_KEY, THEME_PRESETS
from app.db.session import get_db
from app.models.academy import AcademySettings
from app.schemas.auth import BrandingOut
from app.services import files as files_svc

router = APIRouter(prefix="/public", tags=["public"])


# Branding changes rarely, but a saved theme must show at once: browsers always revalidate with
# the ETag (an unchanged branding is a body-less 304), and the frontend keeps it for the whole visit
# and refetches only after an Appearance save (P-SEC).
BRANDING_CACHE_CONTROL = "public, no-cache"


@router.get("/branding", response_model=BrandingOut)
def branding(request: Request, db: Session = Depends(get_db)):
    body = _branding(db).model_dump_json()
    etag = '"' + hashlib.sha256(body.encode()).hexdigest()[:20] + '"'
    headers = {"ETag": etag, "Cache-Control": BRANDING_CACHE_CONTROL}
    if etag in [tag.strip() for tag in request.headers.get("if-none-match", "").split(",")]:
        return Response(status_code=304, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


def _branding(db: Session) -> BrandingOut:
    settings_row = db.scalar(select(AcademySettings))
    if not settings_row:
        preset = THEME_PRESETS[DEFAULT_THEME_KEY]
        return BrandingOut(
            display_name=DEFAULT_DISPLAY_NAME, logo_url=None, primary_color=preset.bg, accent_color=preset.accent,
            theme_key=DEFAULT_THEME_KEY, custom_primary=None, custom_accent=None, whatsapp_url="",
        )
    logo_url = f"/api/v1/public/logo/{settings_row.logo_file_id}" if settings_row.logo_file_id else None
    return BrandingOut(
        display_name=settings_row.display_name,
        logo_url=logo_url,
        primary_color=settings_row.primary_color,
        accent_color=settings_row.accent_color,
        theme_key=settings_row.theme_key,
        custom_primary=settings_row.custom_primary,
        custom_accent=settings_row.custom_accent,
        whatsapp_url=settings_row.whatsapp_url,
    )


@router.get("/logo/{file_id}")
def logo(file_id: str, db: Session = Depends(get_db)):
    # The logo file lives in a private R2 bucket like every other upload, so this can't just be a
    # static URL (BrandingOut.logo_url) -- it redirects to a fresh short-lived presigned URL on
    # every request instead, which is fine for a logo the browser fetches occasionally.
    # Only the academy's *current* logo: this route needs no login, so it must never sign any other
    # file id (materials, question images) someone guesses or copies (SECURITY.md A1).
    current_logo = db.scalar(select(AcademySettings.logo_file_id))
    result = files_svc.signed_url(db, file_id, expires_in=3600) if current_logo and file_id == current_logo else None
    if not result:
        raise NotFoundError(code="FILE_NOT_FOUND", message="الشعار غير موجود")
    url, _ = result
    # The redirect target stays valid for an hour; browsers may reuse the redirect for 5 minutes.
    return RedirectResponse(url, headers={"Cache-Control": "public, max-age=300"})
