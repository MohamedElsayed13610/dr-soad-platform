from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

QuestionTypeL = Literal["image_mcq", "text_mcq"]
DifficultyL = Literal["easy", "medium", "hard"]
ExamKindL = Literal["basic", "mock", "practice", "challenge"]
ChoiceLabelL = Literal["A", "B", "C", "D"]
ExamStateL = Literal["draft", "upcoming", "available", "ended"]


# --------------------------------------------------------------------------------- exam CRUD ----

class ExamIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=5000)
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    duration_minutes: int = Field(default=30, ge=1, le=600)
    passing_score: int = Field(default=50, ge=0, le=100)
    max_attempts: int = Field(default=1, ge=1, le=10)
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @model_validator(mode="after")
    def check_times(self):
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        return self


class ExamPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=5000)
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=600)
    passing_score: int | None = Field(default=None, ge=0, le=100)
    max_attempts: int | None = Field(default=None, ge=1, le=10)
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class AdminExamRow(BaseModel):
    id: int
    title: str
    kind: ExamKindL = "basic"
    course_title: str
    # PHASE-R R6: the exams list groups the papers by stage.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    duration_minutes: int = 0
    group_name: str | None
    state: ExamStateL
    question_count: int
    total_points: int
    attempts_count: int
    average_score: float | None
    locked_count: int
    starts_at: datetime | None
    ends_at: datetime | None


class ExamChoiceOut(BaseModel):
    id: int
    label: ChoiceLabelL
    text: str
    is_correct: bool


class ExamQuestionOut(BaseModel):
    id: int
    question_type: QuestionTypeL
    position: int
    prompt_text: str
    image_url: str | None
    topic: str
    difficulty: DifficultyL
    points: int
    choices: list[ExamChoiceOut]
    # Copied from the bank by the Basics builder (SPEC §6.1); empty for hand-made questions.
    lesson_id: int | None = None
    bank_question_id: int | None = None
    explanation_text: str = ""
    explanation_image_url: str | None = None


class AdminExamDetail(BaseModel):
    id: int
    title: str
    description: str
    course_id: int
    course_title: str
    group_id: int | None
    group_name: str | None
    duration_minutes: int
    passing_score: int
    max_attempts: int
    starts_at: datetime | None
    ends_at: datetime | None
    is_published: bool
    published_at: datetime | None
    state: ExamStateL
    has_attempts: bool
    question_count: int
    total_points: int
    questions: list[ExamQuestionOut]
    kind: ExamKindL = "basic"
    blueprint: dict | None = None


class ExamDeletePreview(BaseModel):
    questions: int
    attempts: int
    answers: int


class PublishError(BaseModel):
    question_numbers: list[int]


# ------------------------------------------------------------------------------- questions ----

class ChoiceIn(BaseModel):
    label: ChoiceLabelL
    text: str = Field(default="", max_length=500)


class TextQuestionIn(BaseModel):
    question_type: Literal["text_mcq"] = "text_mcq"
    prompt_text: str = Field(min_length=1, max_length=5000)
    choices: list[ChoiceIn] = Field(min_length=4, max_length=4)
    correct_label: ChoiceLabelL
    topic: str = Field(default="General", max_length=120)
    difficulty: DifficultyL = "medium"
    points: int = Field(default=1, ge=0, le=100)

    @model_validator(mode="after")
    def check_choices(self):
        labels = {c.label for c in self.choices}
        if labels != {"A", "B", "C", "D"}:
            raise ValueError("choices must cover exactly A, B, C, D")
        return self


class QuestionPatch(BaseModel):
    prompt_text: str | None = Field(default=None, max_length=5000)
    topic: str | None = Field(default=None, max_length=120)
    difficulty: DifficultyL | None = None
    points: int | None = Field(default=None, ge=0, le=100)
    choices: list[ChoiceIn] | None = Field(default=None, min_length=4, max_length=4)
    correct_label: ChoiceLabelL | None = None


class QuestionImageMeta(BaseModel):
    topic: str = Field(default="General", max_length=120)
    difficulty: DifficultyL = "medium"
    points: int = Field(default=1, ge=0, le=100)


class OrderIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=500)


# ----------------------------------------------------------------------------- answer key ----

class AnswerKeyPreviewIn(BaseModel):
    answers: str = Field(min_length=1, max_length=20000)


class AnswerKeyPreviewOut(BaseModel):
    parsed: list[ChoiceLabelL]
    count: int
    question_count: int
    errors: list[str]


class AnswerKeyApplyIn(BaseModel):
    answers: str = Field(min_length=1, max_length=20000)
    points_per_question: int | None = Field(default=None, ge=0, le=100)
    publish: bool = True


# ----------------------------------------------------------------------------------- results ----

ExamResultStatusL = Literal["submitted", "not_taken", "locked"]


class ExamResultLatestOut(BaseModel):
    percentage: int
    score_points: int
    total_points: int
    passed: bool
    submitted_at: datetime | None


class ExamResultRow(BaseModel):
    student_id: int
    full_name: str
    student_code: str | None
    status: ExamResultStatusL
    best: int | None
    latest: ExamResultLatestOut | None
    attempts_used: int


# --------------------------------------------------------------- Basics builder (SPEC §6.1) ----

class BlueprintLessonIn(BaseModel):
    lesson_id: int
    percent: int = Field(ge=0, le=100)


class DifficultySplitIn(BaseModel):
    easy: int = Field(ge=0, le=100)
    medium: int = Field(ge=0, le=100)
    hard: int = Field(ge=0, le=100)

    @model_validator(mode="after")
    def _sums_to_100(self) -> "DifficultySplitIn":
        if self.easy + self.medium + self.hard != 100:
            raise ValueError("توزيع الصعوبة لازم مجموعه يبقى 100%")
        return self


class BlueprintIn(BaseModel):
    total: int = Field(ge=1, le=100)
    lessons: list[BlueprintLessonIn] = Field(min_length=1, max_length=40)
    difficulty: DifficultySplitIn | None = None

    @model_validator(mode="after")
    def _check(self) -> "BlueprintIn":
        ids = [row.lesson_id for row in self.lessons]
        if len(ids) != len(set(ids)):
            raise ValueError("كل درس مرة واحدة بس")
        if sum(row.percent for row in self.lessons) != 100:
            raise ValueError("مجموع النسب لازم يبقى 100%")
        return self


class BasicExamIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    duration_minutes: int = Field(default=30, ge=1, le=600)
    blueprint: BlueprintIn



# ---------------------------------------------------------------------------- mocks (P4) ----

class MockExamIn(BaseModel):
    """SPEC §6.2. `est1_math` only; `sat_math` (two modules) is P8."""

    template: Literal["est1_math", "sat_math"] = "est1_math"
    source_label: str = Field(min_length=2, max_length=120)  # "EST يناير 2025"
    title: str | None = Field(default=None, min_length=2, max_length=180)  # defaults to the source label
    course_id: int | None = None
    # SPEC §16 R1.7: forms pick a track + stage (or a group) and the API resolves the course.
    track: Literal["est", "sat"] | None = None
    stage: Literal["basics", "advanced"] | None = None
    group_id: int | None = None
    duration_minutes: int | None = Field(default=None, ge=10, le=300)  # defaults to settings.est_mock_minutes


class LessonRangeIn(BaseModel):
    from_position: int = Field(ge=1, le=500)
    to_position: int = Field(ge=1, le=500)
    lesson_id: int | None  # None clears the tag

    @model_validator(mode="after")
    def _order(self) -> "LessonRangeIn":
        if self.to_position < self.from_position:
            raise ValueError("رقم آخر سؤال لازم يبقى أكبر من أو يساوي أول سؤال")
        return self


class LessonTagsIn(BaseModel):
    ranges: list[LessonRangeIn] = Field(min_length=1, max_length=100)


class SaveToBankOut(BaseModel):
    saved: int
    already_in_bank: int
    without_lesson: list[int]  # question numbers skipped because they have no lesson
    exam: "AdminExamDetail"
