"""SPEC §10: after a session ends, everyone in its audience who never joined is marked absent
(source `finalize`). Runs every 5 minutes; cancelled (inactive) sessions are left alone."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.live import LiveSession
from app.services.live_sessions import close_attendance

BATCH = 50


def run() -> str:
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        return _run(db)


def _run(db: Session) -> str:
    sessions = db.scalars(
        select(LiveSession)
        .where(LiveSession.ends_at <= utcnow(), LiveSession.attendance_finalized_at.is_(None), LiveSession.is_active.is_(True))
        .order_by(LiveSession.ends_at).limit(BATCH)
    ).all()
    absent = sum(close_attendance(db, s) for s in sessions)
    db.commit()
    return f"closed {len(sessions)} sessions, {absent} absent"
