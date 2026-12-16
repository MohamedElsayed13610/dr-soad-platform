"""Question bank API shapes (SPEC §5, design Admin-Bank)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

TrackL = Literal["est", "sat"]
DifficultyL = Literal["easy", "medium", "hard"]
SourceKindL = Literal["basic", "real_exam"]
LabelL = Literal["A", "B", "C", "D"]
LABELS: tuple[LabelL, ...] = ("A", "B", "C", "D")

MAX_BULK = 60


class BankLessonOut(BaseModel):
    id: int
    title: str
    count: int
    by_difficulty: dict[str, int] = Field(default_factory=dict)  # {"easy", "medium", "hard"}


class BankCourseOut(BaseModel):
    """A Basics course of the track and its lessons (lesson = topic)."""

    id: int
    title: str
    lessons: list[BankLessonOut]


class BankLessonsOut(BaseModel):
    track: TrackL
    courses: list[BankCourseOut]
    no_lesson_count: int  # questions whose lesson was deleted


class BankChoiceIn(BaseModel):
    label: LabelL
    text: str = Field(default="", max_length=2000)


class BankQuestionIn(BaseModel):
    lesson_id: int
    prompt_text: str = Field(default="", max_length=5000)
    image_file_id: str | None = Field(default=None, max_length=36)
    difficulty: DifficultyL = "medium"
    explanation_text: str = Field(default="", max_length=5000)
    explanation_image_file_id: str | None = Field(default=None, max_length=36)
    source_kind: SourceKindL = "basic"
    source_label: str = Field(default="", max_length=120)
    source_number: int | None = Field(default=None, ge=1, le=500)
    choices: list[BankChoiceIn] = Field(default_factory=list, max_length=4)
    correct_label: LabelL

    @model_validator(mode="after")
    def _check(self) -> "BankQuestionIn":
        if not self.prompt_text.strip() and not self.image_file_id:
            raise ValueError("اكتبي نص السؤال أو ارفعي صورة")
        if len({c.label for c in self.choices}) != len(self.choices):
            raise ValueError("كل اختيار يتكتب مرة واحدة")
        return self


class BankQuestionUpdate(BaseModel):
    """PATCH: only the fields sent change."""

    lesson_id: int | None = None
    prompt_text: str | None = Field(default=None, max_length=5000)
    image_file_id: str | None = Field(default=None, max_length=36)
    difficulty: DifficultyL | None = None
    explanation_text: str | None = Field(default=None, max_length=5000)
    explanation_image_file_id: str | None = Field(default=None, max_length=36)
    source_kind: SourceKindL | None = None
    source_label: str | None = Field(default=None, max_length=120)
    source_number: int | None = Field(default=None, ge=1, le=500)
    choices: list[BankChoiceIn] | None = Field(default=None, max_length=4)
    correct_label: LabelL | None = None


class BankChoiceOut(BaseModel):
    label: LabelL
    text: str
    is_correct: bool


class BankQuestionOut(BaseModel):
    id: int
    lesson_id: int | None
    lesson_title: str | None
    track: TrackL
    question_type: Literal["mcq", "numeric"]
    prompt_text: str
    image_file_id: str | None
    image_url: str | None
    difficulty: DifficultyL
    explanation_text: str
    explanation_image_file_id: str | None
    explanation_image_url: str | None
    source_kind: SourceKindL
    source_label: str
    source_number: int | None
    choices: list[BankChoiceOut]
    correct_label: LabelL | None
    used_in_exams: int
    created_at: datetime


class BankQuestionsOut(BaseModel):
    items: list[BankQuestionOut]
    total: int


class BankBulkImagesIn(BaseModel):
    """Way 2: images already uploaded (purpose question_image) + one answer key, in order."""

    lesson_id: int
    difficulty: DifficultyL = "medium"
    file_ids: list[str] = Field(min_length=1, max_length=MAX_BULK)
    answer_key: str = Field(min_length=1, max_length=2000)
    source_kind: SourceKindL = "basic"
    source_label: str = Field(default="", max_length=120)


class BankCreatedOut(BaseModel):
    created: int


class BankImportRow(BaseModel):
    row: int
    data: dict[str, str]
    lesson_id: int | None
    errors: list[str]


class BankImportPreviewOut(BaseModel):
    rows: list[BankImportRow]
    valid: int
    invalid: int


class BankImportCommitIn(BaseModel):
    track: TrackL
    default_lesson_id: int | None = None
    rows: list[dict[str, str]] = Field(min_length=1, max_length=2000)


class BankImportCommitOut(BaseModel):
    created: int
    failed: list[BankImportRow]
