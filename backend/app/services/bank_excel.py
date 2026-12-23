"""Way 3 of adding bank questions (SPEC §5): an Excel sheet from the downloadable template —
question, A, B, C, D, correct, lesson, difficulty, explanation. Preview validates every row;
commit validates again and adds the good rows. Same file limits as the students import
(SECURITY.md B8): size, zip-bomb guard, row cap."""

from __future__ import annotations

import io
import itertools

from fastapi import Request
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from app.core.search import normalize_search_text
from app.models.bank import BankChoice, BankQuestion, BankQuestionType, BankSourceKind
from app.models.courses import CourseTrack
from app.models.exams import ChoiceLabel, Difficulty
from app.models.identity import User
from app.schemas.bank import LABELS, BankImportCommitOut, BankImportPreviewOut, BankImportRow
from app.services.audit import record_audit
from app.services.bank import lessons_with_counts
from app.services.excel_safe import save_workbook
from app.services.students_excel import MAX_COLUMNS, _check_xlsx_container

COLUMNS: list[tuple[str, str, str]] = [
    ("question", "Question", "السؤال"),
    ("a", "Choice A", "الاختيار A"),
    ("b", "Choice B", "الاختيار B"),
    ("c", "Choice C", "الاختيار C"),
    ("d", "Choice D", "الاختيار D"),
    ("correct", "Correct (A-D)", "الإجابة الصحيحة"),
    ("lesson", "Lesson (blank = the lesson you picked)", "الدرس"),
    ("difficulty", "Difficulty (easy/medium/hard)", "الصعوبة"),
    ("explanation", "Explanation", "الشرح"),
]
KEYS = {c[0] for c in COLUMNS}
MAX_ROWS = 1000
MAX_BYTES = 2 * 1024 * 1024
TEXT_LIMIT = 2000  # per cell for this sheet (questions are longer than student names)
DIFFICULTY = {"easy": "easy", "medium": "medium", "hard": "hard", "سهل": "easy", "متوسط": "medium", "صعب": "hard", "": "medium"}


def build_template() -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Questions"
    ws.append([f"{key}: {en} / {ar}" for key, en, ar in COLUMNS])
    ws.append(["What is the slope of y = 3x + 2?", "2", "3", "-2", "1/3", "B", "", "easy", "The slope is the coefficient of x."])
    buf = io.BytesIO()
    save_workbook(wb, buf)
    return buf.getvalue()


def _header_key(cell) -> str | None:
    text = str(cell or "")
    if ":" not in text:
        return None
    key = text.split(":", 1)[0].strip().lower()
    return key if key in KEYS else None


def read_rows(content: bytes) -> list[dict[str, str]]:
    if len(content) > MAX_BYTES:
        raise ValueError("الملف أكبر من 2 ميجابايت")
    _check_xlsx_container(content)
    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        rows = [[c if c is not None else "" for c in row[:MAX_COLUMNS]] for row in itertools.islice(wb.active.iter_rows(values_only=True), MAX_ROWS + 2)]
        wb.close()
    except Exception:  # noqa: BLE001 — any parse failure of an uploaded file is the file's fault
        raise ValueError("الملف تالف أو مش ملف Excel. استخدمي القالب المتاح للتحميل") from None
    if not rows:
        return []
    header = [_header_key(c) for c in rows[0]]
    if "question" not in header or "correct" not in header:
        raise ValueError("أول صف في الملف مش زي القالب — نزّلي القالب واستخدميه")
    if len(rows) > MAX_ROWS + 1:
        raise ValueError(f"الملف فيه أكتر من {MAX_ROWS} سؤال. قسّميه على أكتر من ملف")
    out = []
    for raw in rows[1:]:
        if all(str(c).strip() == "" for c in raw):
            continue
        record = {key: str(raw[i]).strip()[:TEXT_LIMIT] for i, key in enumerate(header) if key and i < len(raw)}
        out.append(record)
    return out


def _lesson_index(db: Session, academy_id: int, track: str) -> tuple[dict[str, int], set[int]]:
    lessons = [lesson for course in lessons_with_counts(db, academy_id, track).courses for lesson in course.lessons]
    by_title: dict[str, int] = {}
    for lesson in lessons:
        by_title.setdefault(normalize_search_text(lesson.title), lesson.id)
    return by_title, {lesson.id for lesson in lessons}


def _validate(row_no: int, data: dict[str, str], by_title: dict[str, int], lesson_ids: set[int], default_lesson_id: int | None) -> BankImportRow:
    clean = {k: str(v or "").strip()[:TEXT_LIMIT] for k, v in data.items() if k in KEYS}
    errors: list[str] = []
    if not clean.get("question"):
        errors.append("السؤال فاضي")
    missing = [label for label in LABELS if not clean.get(label.lower())]
    if missing:
        errors.append("ناقص الاختيار " + "، ".join(missing))
    correct = clean.get("correct", "").upper()
    if correct not in LABELS:
        errors.append("الإجابة الصحيحة لازم تكون A أو B أو C أو D")
    if clean.get("difficulty", "").lower() not in DIFFICULTY:
        errors.append("الصعوبة: easy أو medium أو hard")
    lesson_id: int | None
    title = clean.get("lesson", "")
    if title:
        lesson_id = by_title.get(normalize_search_text(title))
        if lesson_id is None:
            errors.append(f"الدرس «{title[:60]}» مش موجود في دروس البيزكس")
    else:
        lesson_id = default_lesson_id if default_lesson_id in lesson_ids else None
        if lesson_id is None:
            errors.append("اكتبي اسم الدرس أو اختاري درس قبل الرفع")
    return BankImportRow(row=row_no, data=clean, lesson_id=lesson_id, errors=errors)


def preview(db: Session, academy_id: int, track: str, default_lesson_id: int | None, content: bytes) -> BankImportPreviewOut:
    by_title, lesson_ids = _lesson_index(db, academy_id, track)
    rows = [_validate(i + 2, data, by_title, lesson_ids, default_lesson_id) for i, data in enumerate(read_rows(content))]
    invalid = sum(1 for r in rows if r.errors)
    return BankImportPreviewOut(rows=rows, valid=len(rows) - invalid, invalid=invalid)


def commit(db: Session, academy_id: int, track: str, default_lesson_id: int | None, rows: list[dict[str, str]], actor: User, request: Request | None) -> BankImportCommitOut:
    by_title, lesson_ids = _lesson_index(db, academy_id, track)
    checked = [_validate(i + 2, data, by_title, lesson_ids, default_lesson_id) for i, data in enumerate(rows)]
    created = 0
    for row in checked:
        if row.errors or row.lesson_id is None:
            continue
        d = row.data
        correct = d["correct"].upper()
        db.add(BankQuestion(
            academy_id=academy_id, lesson_id=row.lesson_id, track=CourseTrack(track), question_type=BankQuestionType.mcq,
            prompt_text=d["question"], difficulty=Difficulty(DIFFICULTY[d.get("difficulty", "").lower()]),
            explanation_text=d.get("explanation", ""), source_kind=BankSourceKind.basic, created_by=actor.id,
            choices=[BankChoice(label=ChoiceLabel(label), text=d[label.lower()], is_correct=label == correct) for label in LABELS],
        ))
        created += 1
    failed = [r for r in checked if r.errors]
    record_audit(db, academy_id=academy_id, actor=actor, action="bank.question.import", entity_type="bank", entity_id=track, summary={"created": created, "failed": len(failed)}, request=request)
    db.commit()
    return BankImportCommitOut(created=created, failed=failed)
