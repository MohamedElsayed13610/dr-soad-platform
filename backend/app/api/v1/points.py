from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin, require_student
from app.db.session import get_db
from app.models.identity import User
from app.schemas.points import PointEventOut
from app.services import points as points_svc
from app.services.students import get_student_or_404

router = APIRouter(tags=["points"])


@router.get("/me/points/history", response_model=list[PointEventOut])
def my_points_history(user: User = Depends(require_student), db: Session = Depends(get_db)):
    """«نقطي جت منين»: the student's latest 20 point events (her own only)."""
    return points_svc.history(db, user.id)


@router.get("/admin/students/{student_id}/points/history", response_model=list[PointEventOut])
def student_points_history(
    student_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    """The same list on the student file."""
    student = get_student_or_404(db, academy_id, student_id)
    return points_svc.history(db, student.id)
