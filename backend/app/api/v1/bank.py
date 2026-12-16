"""Question bank routes (SPEC §5). Admins and assistants (SPEC §12)."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin
from app.core.errors import ValidationAppError
from app.core.uploads import read_capped
from app.db.session import get_db
from app.models.identity import User
from app.schemas.bank import (
    BankBulkImagesIn,
    BankCreatedOut,
    BankImportCommitIn,
    BankImportCommitOut,
    BankImportPreviewOut,
    BankLessonsOut,
    BankQuestionIn,
    BankQuestionOut,
    BankQuestionsOut,
    BankQuestionUpdate,
)
from app.services import bank as svc
from app.services import bank_excel

router = APIRouter(prefix="/admin/bank", tags=["admin:bank"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("/lessons", response_model=BankLessonsOut)
def bank_lessons(track: Literal["est", "sat"] = "est", _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.lessons_with_counts(db, academy_id, track)


@router.get("/questions", response_model=BankQuestionsOut)
def bank_questions(
    track: Literal["est", "sat"] = "est",
    lesson_id: int | None = None,
    no_lesson: bool = False,
    difficulty: Literal["easy", "medium", "hard"] | None = None,
    source: Literal["basic", "real_exam"] | None = None,
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    return svc.list_questions(db, academy_id, track=track, lesson_id=lesson_id, no_lesson=no_lesson, difficulty=difficulty, source=source)


@router.post("/questions", response_model=BankQuestionOut, status_code=201)
def create_bank_question(payload: BankQuestionIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return svc.question_out(db, svc.create_question(db, academy_id, payload, admin, request))


@router.patch("/questions/{question_id}", response_model=BankQuestionOut)
def update_bank_question(question_id: int, payload: BankQuestionUpdate, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    q = svc.get_question_or_404(db, academy_id, question_id)
    return svc.question_out(db, svc.update_question(db, academy_id, q, payload, admin, request))


@router.delete("/questions/{question_id}")
def delete_bank_question(question_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)) -> dict[str, bool]:
    q = svc.get_question_or_404(db, academy_id, question_id)
    return {"archived": svc.delete_question(db, academy_id, q, admin, request)}


@router.post("/questions/bulk-images", response_model=BankCreatedOut, status_code=201)
def bulk_image_questions(payload: BankBulkImagesIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return BankCreatedOut(created=svc.bulk_images(db, academy_id, payload, admin, request))


@router.get("/import/template.xlsx")
def bank_template(_: User = Depends(require_admin)):
    return Response(content=bank_excel.build_template(), media_type=XLSX, headers={"Content-Disposition": "attachment; filename=question-bank-template.xlsx"})


@router.post("/import/preview", response_model=BankImportPreviewOut)
async def bank_import_preview(
    file: UploadFile = File(...), track: Literal["est", "sat"] = Form("est"), default_lesson_id: int | None = Form(None),
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    content = await read_capped(file, bank_excel.MAX_BYTES)
    try:
        return bank_excel.preview(db, academy_id, track, default_lesson_id, content)
    except ValueError as exc:
        raise ValidationAppError(code="IMPORT_FILE_INVALID", message=str(exc)) from None


@router.post("/import/commit", response_model=BankImportCommitOut)
def bank_import_commit(payload: BankImportCommitIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    return bank_excel.commit(db, academy_id, payload.track, payload.default_lesson_id, payload.rows, admin, request)
