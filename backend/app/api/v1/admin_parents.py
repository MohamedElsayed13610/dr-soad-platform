"""Admin side of the parent portal and teacher notes (SPEC §12). Assistants may use these too:
they manage students."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin
from app.db.session import get_db
from app.models.identity import User
from app.schemas.parents import NoteIn, NoteOut, NotePatch, ParentPortalCreated, ParentPortalIn, ParentPortalOut
from app.services import parents as svc
from app.services.students import get_student_or_404

router = APIRouter(prefix="/admin", tags=["admin:parents"])


@router.get("/students/{student_id}/parent-portal", response_model=ParentPortalOut)
def get_portal(student_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.portal_status(db, get_student_or_404(db, academy_id, student_id).id)


@router.post("/students/{student_id}/parent-portal", response_model=ParentPortalCreated)
def enable_portal(student_id: int, payload: ParentPortalIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    student = get_student_or_404(db, academy_id, student_id)
    code = svc.enable_portal(db, academy_id, student, name=payload.name, phone=payload.phone, relation=payload.relation, actor=admin, request=request)
    return ParentPortalCreated(portal=svc.portal_status(db, student.id), generated_code=code)


@router.post("/students/{student_id}/parent-portal/reset", response_model=ParentPortalCreated)
def reset_portal_code(student_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    student = get_student_or_404(db, academy_id, student_id)
    code = svc.reset_code(db, academy_id, student, admin, request)
    return ParentPortalCreated(portal=svc.portal_status(db, student.id), generated_code=code)


@router.delete("/students/{student_id}/parent-portal", status_code=204)
def disable_portal(student_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    svc.disable_portal(db, academy_id, get_student_or_404(db, academy_id, student_id), admin, request)
    return Response(status_code=204)


@router.get("/students/{student_id}/notes", response_model=list[NoteOut])
def list_notes(student_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.list_notes(db, get_student_or_404(db, academy_id, student_id).id)


@router.post("/students/{student_id}/notes", response_model=NoteOut, status_code=201)
def add_note(student_id: int, payload: NoteIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.add_note(db, academy_id, get_student_or_404(db, academy_id, student_id), payload, admin, request)


@router.patch("/notes/{note_id}", response_model=NoteOut)
def update_note(note_id: int, payload: NotePatch, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.update_note(db, academy_id, note_id, payload, admin, request)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    svc.delete_note(db, academy_id, note_id, admin, request)
    return Response(status_code=204)
