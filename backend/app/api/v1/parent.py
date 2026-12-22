"""The parent portal (SPEC §12): read-only, strictly scoped to linked children."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import require_parent
from app.db.session import get_db
from app.models.identity import User
from app.services import parents as svc

router = APIRouter(prefix="/parent", tags=["parent"])


class ChildOut(BaseModel):
    id: int
    full_name: str


@router.get("/children", response_model=list[ChildOut])
def my_children(parent: User = Depends(require_parent), db: Session = Depends(get_db)):
    return [ChildOut(id=c.id, full_name=c.full_name) for c in svc.children_of(db, parent)]
