from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_student
from app.db.session import get_db
from app.models.identity import User
from app.schemas.dashboard import DashboardOut
from app.schemas.me_profile import MyProfileOut
from app.services import dashboard as dashboard_svc
from app.services import me_profile as profile_svc

router = APIRouter(prefix="/me", tags=["me:dashboard"])


@router.get("/dashboard", response_model=DashboardOut)
def my_dashboard(user: User = Depends(require_student), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return dashboard_svc.get_dashboard(db, academy_id, user)


@router.get("/profile", response_model=MyProfileOut)
def my_profile(user: User = Depends(require_student), db: Session = Depends(get_db)):
    """PHASE-R R6: the student's own file (name, code, group, stage, phones, subscription)."""
    return profile_svc.my_profile(db, user)
