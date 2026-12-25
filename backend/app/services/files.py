"""The `files` table wrapper (ARCHITECTURE.md §2.1, §12): every upload goes through here, other
tables reference `files.id`. Deletion is handled entirely by the DB triggers created in the
migration (queue into pending_file_deletions) plus app/jobs/file_cleanup.py — nothing in this
module ever needs to remember to clean up a file itself.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import NotFoundError, ServiceUnavailableError, ValidationAppError
from app.models.files import File, FilePurpose
from app.models.identity import User
from app.services import storage_r2

log = logging.getLogger(__name__)
_warned_no_storage = False


def storage_ready() -> bool:
    """Whether files can be uploaded and signed. When storage isn't configured, pages still load
    (images and files come back without a URL) instead of failing with a 500; the admin home shows
    a warning (admin_dashboard._warnings), and uploads and new image exams say why they can't go on."""
    global _warned_no_storage
    ready = storage_r2.files_storage_ready()
    if not ready and not _warned_no_storage:
        _warned_no_storage = True
        log.warning("file storage is not configured (R2_ENDPOINT_URL / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY): files are served without URLs")
    return ready


def storage_unavailable(message: str = "تخزين الملفات مش متظبط على السيرفر، فالملفات والصور مش متاحة دلوقتي") -> ServiceUnavailableError:
    return ServiceUnavailableError(code="STORAGE_NOT_CONFIGURED", message=message)


def require_storage() -> None:
    if not storage_ready():
        raise storage_unavailable()


def save_upload(db: Session, academy_id: int, purpose: str, content: bytes, original_name: str, uploaded_by: User) -> File:
    require_storage()
    content_type, content = storage_r2.sanitize_upload(purpose, content)
    ext = storage_r2.ext_for_content_type(content_type)
    key = storage_r2.new_storage_key(academy_id, purpose, ext)
    storage_r2.upload_bytes(settings.r2_bucket_files, key, content, content_type)

    row = File(
        academy_id=academy_id,
        bucket=settings.r2_bucket_files,
        storage_key=key,
        purpose=FilePurpose(purpose),
        content_type=content_type,
        size_bytes=len(content),
        original_name=(original_name or "")[:255],
        uploaded_by=uploaded_by.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def get_file_or_404(db: Session, academy_id: int, file_id: str) -> File:
    row = db.get(File, file_id)
    if not row or row.academy_id != academy_id:
        raise NotFoundError(code="FILE_NOT_FOUND", message="الملف ده مش موجود")
    return row


def require_file(db: Session, academy_id: int, file_id: str, *purposes: FilePurpose) -> File:
    """A file id sent by the client must be one of this academy's uploads, made for this use
    (SECURITY.md B7): a question image can't become a course cover, nor another academy's file."""
    row = db.get(File, file_id)
    if not row or row.academy_id != academy_id or row.purpose not in purposes:
        raise ValidationAppError(code="FILE_INVALID", message="الملف ده مش مناسب هنا، ارفعيه من جديد")
    return row


def signed_urls(db: Session, file_ids: Iterable[str | None], *, expires_in: int = 300) -> dict[str, str]:
    """Presigned GET URLs for many files with a single query for their rows (file_id -> URL).
    Ids that are None or have no row are simply absent from the result, and so is every id when
    storage isn't configured (storage_ready)."""
    ids = {file_id for file_id in file_ids if file_id}
    if not ids or not storage_ready():
        return {}
    rows = db.scalars(select(File).where(File.id.in_(ids))).all()
    return {row.id: storage_r2.presigned_get_url(row.bucket, row.storage_key, expires_in=expires_in) for row in rows}


def signed_url(db: Session, file_id: str, *, expires_in: int = 300, disposition: str | None = None) -> tuple[str, datetime] | None:
    """None when the file has no row, or when storage isn't configured (storage_ready): routes that
    hand out one file call require_storage() first, so the user sees why rather than a 404."""
    if not storage_ready():
        return None
    row = db.get(File, file_id)
    if not row:
        return None
    url = storage_r2.presigned_get_url(row.bucket, row.storage_key, expires_in=expires_in, disposition=disposition)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    return url, expires_at
