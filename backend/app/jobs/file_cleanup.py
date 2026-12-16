"""Deletes queued R2 objects (ARCHITECTURE.md §8, §2.1): every DELETE/UPDATE on a file-referencing
column queues a row here via a DB trigger; this job does the actual R2 delete + retires the row,
with exponential backoff on failure (1 min -> 6 h, capped).

A file can be referenced by more than one row: exam questions copied from the bank share the bank
question's image (SPEC §6.1). A queued file that any column still points to is kept and its queue
row retired; the last row to let go of it queues it again.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.time import utcnow
from app.models.files import File, PendingFileDeletion
from app.services import storage_r2

BATCH_SIZE = 100
MAX_BACKOFF_MINUTES = 360


def _next_backoff(attempts: int) -> timedelta:
    minutes = min(MAX_BACKOFF_MINUTES, 2**attempts)  # 1, 2, 4, 8, ... capped at 6h
    return timedelta(minutes=minutes)


def run() -> str:
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        return _run(db)


# Every column with a foreign key to files.id, read from the catalog so new ones are covered too.
_REFERENCING_COLUMNS = text(
    """
    SELECT quote_ident(cl.relname), quote_ident(a.attname)
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.confrelid = 'files'::regclass
    ORDER BY 1, 2
    """
)


def _still_referenced(db: Session, columns: list[tuple[str, str]], file_id: str) -> bool:
    # Identifiers come from the catalog (quote_ident), the value is a bound parameter.
    return any(
        db.scalar(text(f"SELECT 1 FROM {table} WHERE {column} = :file_id LIMIT 1"), {"file_id": file_id})
        for table, column in columns
    )


def _run(db: Session) -> str:
    now = utcnow()
    rows = db.scalars(
        select(PendingFileDeletion).where(PendingFileDeletion.next_attempt_at <= now).order_by(PendingFileDeletion.next_attempt_at).limit(BATCH_SIZE)
    ).all()
    deleted = 0
    failed = 0
    kept = 0
    columns = [(t, c) for t, c in db.execute(_REFERENCING_COLUMNS).all()] if rows else []
    for row in rows:
        if _still_referenced(db, columns, row.file_id):
            db.delete(row)
            kept += 1
            db.commit()
            continue
        ok = storage_r2.delete_object(row.bucket, row.storage_key)
        if ok:
            file_row = db.get(File, row.file_id)
            if file_row:
                db.delete(file_row)
            db.delete(row)
            deleted += 1
        else:
            row.attempts += 1
            row.last_error = "R2 delete failed"
            row.next_attempt_at = now + _next_backoff(row.attempts)
            failed += 1
        db.commit()
    return f"deleted={deleted} failed={failed} kept={kept} scanned={len(rows)}"
