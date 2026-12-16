"""Catch-all audit for admin actions (docs/dr-soad/SECURITY.md B11).

Routes with their own audit entry (student.create, exam.publish, ...) keep it. Every *other*
successful admin write (course builder: sections, lessons, materials and their links; uploads; ...)
and every export gets one generic row here, so nothing an admin or assistant changes or downloads
goes unrecorded. `record_audit(request=...)` marks the request, so this never doubles up.
"""

from __future__ import annotations

import re

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request

from app.core.config import settings
from app.core.security import decode_access_token

_UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
_EXPORT = re.compile(r"(\.xlsx|\.pdf|/export\b)")


def should_audit(method: str, path: str, status_code: int) -> str | None:
    """The generic action name for this admin request, or None."""
    if status_code >= 400 or not path.startswith(f"{settings.api_prefix}/admin"):
        return None
    if method in _UNSAFE:
        return "admin.write"
    if method == "GET" and _EXPORT.search(path):
        return "admin.export"
    return None


def _record(user_id: int, action: str, method: str, path: str, ip: str) -> None:
    from app.db.scope import get_default_academy_id
    from app.db.session import SessionLocal
    from app.models.audit import AuditLog
    from app.models.identity import User

    with SessionLocal() as db:
        actor = db.get(User, user_id)
        if actor is None:
            return
        db.add(AuditLog(
            academy_id=get_default_academy_id(db), actor_id=actor.id, actor_label=actor.full_name, action=action,
            entity_type="request", entity_id=path.removeprefix(settings.api_prefix)[:100],
            summary={"method": method, "path": path}, ip=ip[:64],
        ))
        db.commit()


async def audit_admin_request(request: Request, status_code: int) -> None:
    action = should_audit(request.method, request.url.path, status_code)
    if action is None or request.scope.get("state", {}).get("audited"):
        return
    token = request.cookies.get("access_token")
    try:
        user_id = int(decode_access_token(token)["sub"]) if token else None
    except Exception:  # noqa: BLE001 — no valid token means the route itself refused the request
        user_id = None
    if user_id is None:
        return
    ip = request.client.host if request.client else ""
    await run_in_threadpool(_record, user_id, action, request.method, request.url.path, ip)
