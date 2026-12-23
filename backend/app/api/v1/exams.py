from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import current_academy_id, require_admin
from app.core.errors import ValidationAppError
from app.core.uploads import read_capped
from app.db.session import get_db
from app.models.identity import User
from app.schemas.admin_attempts import (
    AdminAttemptDetail,
    AdminAttemptRow,
    ExtraTimeIn,
    LateStudentsOut,
    NewAttemptIn,
    ReopenForStudentIn,
    UnlockAttemptIn,
)
from app.schemas.attempt_report import AttemptReport
from app.schemas.common import Page
from app.schemas.exams import (
    AdminExamDetail,
    AdminExamRow,
    AnswerKeyApplyIn,
    AnswerKeyPreviewIn,
    AnswerKeyPreviewOut,
    BasicExamIn,
    BlueprintIn,
    ExamDeletePreview,
    ExamIn,
    ExamPatch,
    ExamResultRow,
    LessonTagsIn,
    MockExamIn,
    OrderIn,
    QuestionImageMeta,
    QuestionPatch,
    SaveToBankOut,
    TextQuestionIn,
)
from app.services import admin_attempts as attempts_svc
from app.services import attempt_report as report_svc
from app.services import exam_builder as builder
from app.services import exams as svc
from app.services import mock_builder as mocks
from app.services import stages
from app.services.storage_r2 import ALLOWED_BY_PURPOSE

router = APIRouter(prefix="/admin/exams", tags=["admin:exams"])
questions_router = APIRouter(prefix="/admin/questions", tags=["admin:exams"])
attempts_router = APIRouter(prefix="/admin/attempts", tags=["admin:exams"])


@router.get("", response_model=Page[AdminExamRow])
def list_exams(
    q: str | None = None, course_id: int | None = None, state: str | None = None,
    page: int = 1, page_size: int = Query(default=25, le=100),
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    return svc.list_exams(db, academy_id, q, course_id, state, page, page_size)


@router.post("", response_model=AdminExamDetail, status_code=201)
def create_exam(payload: ExamIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    stages.fill_course_id(db, academy_id, payload, required=True)
    return svc.create_exam(db, academy_id, payload, admin, request)


@router.post("/basic", response_model=AdminExamDetail, status_code=201)
def build_basic_exam(payload: BasicExamIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """Basics builder step 1 (SPEC §6.1): saves a draft and draws its questions from the bank."""
    stages.fill_course_id(db, academy_id, payload, required=True)
    return builder.create_basic_exam(db, academy_id, payload, admin, request)


@router.post("/mock", response_model=AdminExamDetail, status_code=201)
def create_mock_exam(payload: MockExamIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """SPEC §6.2: an empty mock from a template; images and key go through the usual exam endpoints."""
    stages.fill_course_id(db, academy_id, payload, required=True)
    return mocks.create_mock(db, academy_id, payload, admin, request)


@router.put("/{exam_id}/lessons", response_model=AdminExamDetail)
def tag_mock_lessons(exam_id: int, payload: LessonTagsIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """"Q1–Q5 → lesson X" (SPEC §6.2)."""
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return mocks.tag_lessons(db, academy_id, exam, payload, admin, request)


@router.post("/{exam_id}/save-to-bank", response_model=SaveToBankOut)
def save_mock_to_bank(exam_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """"احفظ في البنك": tagged questions become real_exam bank questions."""
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return mocks.save_to_bank(db, academy_id, exam, admin, request)


@router.put("/{exam_id}/blueprint", response_model=AdminExamDetail)
def redraw_basic_exam(exam_id: int, payload: BlueprintIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return builder.redraw(db, academy_id, exam, payload, admin, request)


@router.post("/{exam_id}/questions/{question_id}/replace", response_model=AdminExamDetail)
def replace_drawn_question(exam_id: int, question_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return builder.replace_question(db, academy_id, exam, svc.get_question_or_404(db, question_id), admin, request)


@router.get("/{exam_id}", response_model=AdminExamDetail)
def get_exam(exam_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.exam_detail(db, exam)


@router.patch("/{exam_id}", response_model=AdminExamDetail)
def update_exam(exam_id: int, payload: ExamPatch, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    stages.fill_course_id(db, academy_id, payload, required=False)
    return svc.update_exam(db, academy_id, exam, payload, admin, request)


@router.get("/{exam_id}/delete-preview", response_model=ExamDeletePreview)
def delete_preview(exam_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.delete_preview(db, exam)


@router.delete("/{exam_id}", status_code=204)
def delete_exam(exam_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    svc.delete_exam(db, academy_id, exam, admin, request)


@router.post("/{exam_id}/publish", response_model=AdminExamDetail)
def publish_exam(exam_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.publish_exam(db, academy_id, exam, admin, request)


@router.post("/{exam_id}/unpublish", response_model=AdminExamDetail)
def unpublish_exam(exam_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.unpublish_exam(db, academy_id, exam, admin, request)


@router.post("/{exam_id}/question-images", response_model=AdminExamDetail, status_code=201)
async def upload_question_images(
    exam_id: int, request: Request,
    files: list[UploadFile] = File(...), topic: str = Form(default="General"), difficulty: str = Form(default="medium"), points: int = Form(default=1),
    admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    if len(files) > 10:
        raise ValidationAppError(code="TOO_MANY_FILES", message="حد أقصى 10 صور لكل طلب")
    max_bytes = ALLOWED_BY_PURPOSE["question_image"][1]
    contents = [(f.filename or "", await read_capped(f, max_bytes)) for f in files]
    meta = QuestionImageMeta(topic=topic, difficulty=difficulty, points=points)
    return svc.add_image_questions(db, academy_id, exam, contents, meta, admin, request)


@router.post("/{exam_id}/questions", response_model=AdminExamDetail, status_code=201)
def add_text_question(exam_id: int, payload: TextQuestionIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.add_text_question(db, academy_id, exam, payload, admin, request)


@router.put("/{exam_id}/questions/order", response_model=AdminExamDetail)
def reorder_questions(exam_id: int, payload: OrderIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.reorder_questions(db, academy_id, exam, payload.ids, admin, request)


@router.post("/{exam_id}/answer-key/preview", response_model=AnswerKeyPreviewOut)
def preview_answer_key(exam_id: int, payload: AnswerKeyPreviewIn, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.preview_answer_key(exam, payload.answers)


@router.post("/{exam_id}/answer-key", response_model=AdminExamDetail)
def apply_answer_key(exam_id: int, payload: AnswerKeyApplyIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.apply_answer_key(db, academy_id, exam, payload.answers, payload.points_per_question, payload.publish, admin, request)


@router.get("/{exam_id}/results", response_model=list[ExamResultRow])
def exam_results(exam_id: int, status: str | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return svc.exam_results(db, exam, status)


@router.get("/{exam_id}/results.xlsx")
def exam_results_xlsx(exam_id: int, status: str | None = None, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    rows = svc.exam_results(db, exam, status)
    content = svc.export_exam_results_xlsx(exam, rows)
    return Response(content=content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": f"attachment; filename=results-{exam_id}.xlsx"})


@router.get("/{exam_id}/attempts", response_model=Page[AdminAttemptRow])
def list_exam_attempts(
    exam_id: int, status: str | None = None, page: int = 1, page_size: int = Query(default=25, le=100),
    _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db),
):
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return attempts_svc.list_attempts(db, academy_id, exam, status, page, page_size)


@router.get("/{exam_id}/late", response_model=LateStudentsOut)
def list_late_students(exam_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """PHASE-R R6: who the exam was for and never took it, once its window closed."""
    return attempts_svc.late_students(db, svc.get_exam_or_404(db, academy_id, exam_id))


@router.post("/{exam_id}/reopen", response_model=AdminAttemptDetail, status_code=201)
def reopen_for_student(exam_id: int, payload: ReopenForStudentIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """«افتحي الامتحان للطالب ده تاني»: a granted try for one late student (audited)."""
    exam = svc.get_exam_or_404(db, academy_id, exam_id)
    return attempts_svc.reopen_for_student(db, academy_id, exam, payload, admin, request)


def _exam_for_question(db: Session, academy_id: int, question_id: int):
    question = svc.get_question_or_404(db, question_id)
    exam = svc.get_exam_or_404(db, academy_id, question.exam_id)
    return question, exam


@questions_router.patch("/{question_id}", response_model=AdminExamDetail)
def update_question(question_id: int, payload: QuestionPatch, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    question, exam = _exam_for_question(db, academy_id, question_id)
    return svc.update_question(db, academy_id, exam, question, payload, admin, request)


@questions_router.delete("/{question_id}", response_model=AdminExamDetail)
def delete_question(question_id: int, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    question, exam = _exam_for_question(db, academy_id, question_id)
    return svc.delete_question(db, academy_id, exam, question, admin, request)


# ------------------------------------------------------------------------------- attempts (Phase 7) ----

@attempts_router.get("/{attempt_id}", response_model=AdminAttemptDetail)
def get_attempt(attempt_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    attempt = attempts_svc.get_attempt_or_404(db, academy_id, attempt_id)
    return attempts_svc.get_attempt_detail(db, academy_id, attempt)


@attempts_router.get("/{attempt_id}/report", response_model=AttemptReport)
def get_attempt_report(attempt_id: int, _: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    """SPEC §6.4 "admin version for any student": the same report the student sees."""
    return report_svc.build_report(db, attempts_svc.get_attempt_or_404(db, academy_id, attempt_id))


@attempts_router.post("/{attempt_id}/unlock", response_model=AdminAttemptDetail)
def unlock_attempt(attempt_id: int, payload: UnlockAttemptIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    attempt = attempts_svc.get_attempt_or_404(db, academy_id, attempt_id)
    return attempts_svc.unlock_attempt(db, academy_id, attempt, payload.reason, payload.extra_minutes, admin, request)


@attempts_router.post("/{attempt_id}/extra-time", response_model=AdminAttemptDetail)
def grant_extra_time(attempt_id: int, payload: ExtraTimeIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    attempt = attempts_svc.get_attempt_or_404(db, academy_id, attempt_id)
    return attempts_svc.grant_extra_time(db, academy_id, attempt, payload.reason, payload.minutes, admin, request)


@attempts_router.post("/{attempt_id}/new-attempt", response_model=AdminAttemptDetail)
def grant_new_attempt(attempt_id: int, payload: NewAttemptIn, request: Request, admin: User = Depends(require_admin), academy_id: int = Depends(current_academy_id), db: Session = Depends(get_db)):
    attempt = attempts_svc.get_attempt_or_404(db, academy_id, attempt_id)
    return attempts_svc.grant_new_attempt(db, academy_id, attempt, payload.reason, payload.extra_minutes, admin, request)
