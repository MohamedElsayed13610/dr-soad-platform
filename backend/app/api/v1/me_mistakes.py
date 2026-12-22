from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_student
from app.core.rate_limit import PRACTICE_PER_USER, rate_limiter
from app.db.session import get_db
from app.models.identity import User
from app.schemas.mistakes import MistakesOut, PracticeIn
from app.schemas.student_exams import AttemptPayload
from app.services import mistakes as svc

router = APIRouter(tags=["me:mistakes"])


@router.get("/me/mistakes", response_model=MistakesOut)
def get_mistakes(user: User = Depends(require_student), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """SPEC §7 «أخطائي»: counters, open questions by lesson."""
    return svc.overview(db, academy_id, user)


@router.post("/me/mistakes/practice", response_model=AttemptPayload, status_code=201)
def start_practice(
    payload: PracticeIn, request: Request, user: User = Depends(require_student),
    academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    """Builds her review quiz from the chosen lessons and starts it."""
    rate_limiter.hit(f"practice:{user.id}", *PRACTICE_PER_USER)
    return svc.create_practice(db, academy_id, user, payload, request)
