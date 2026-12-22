from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_student
from app.db.session import get_db
from app.models.identity import User
from app.schemas.analytics import AnalyticsOut
from app.services import analytics as svc

router = APIRouter(tags=["me:analytics"])


@router.get("/me/analytics", response_model=AnalyticsOut)
def get_analytics(
    stage: Literal["basics", "advanced"] | None = Query(None),
    user: User = Depends(require_student), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    """SPEC §13 «تحليلاتي»: her own results for one stage (default: her current stage)."""
    return svc.my_analytics(db, academy_id, user, stage)
