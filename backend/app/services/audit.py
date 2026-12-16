from __future__ import annotations

from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.models.identity import User


def record_audit(
    db: Session,
    *,
    academy_id: int,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: str,
    summary: dict[str, Any] | None = None,
    request: Request | None = None,
) -> None:
    """Adds an audit_logs row to the current (uncommitted) transaction. The caller commits."""
    ip = ""
    if request is not None:
        # Tells the catch-all admin audit (services/admin_audit.py) this request is already logged.
        request.state.audited = True
        # The socket peer as uvicorn resolved it from the trusted proxy's X-Forwarded-For; the raw
        # header is client-controlled when a request skips the proxy (SECURITY.md A7).
        ip = request.client.host if request.client else ""
    db.add(
        AuditLog(
            academy_id=academy_id,
            actor_id=actor.id if actor else None,
            actor_label=actor.full_name if actor else "",
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            summary=jsonable_encoder(summary or {}),
            ip=ip[:64],
        )
    )
