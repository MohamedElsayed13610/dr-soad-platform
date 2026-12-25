"""«أخطائي» (SPEC §7, design Student-Mistakes)."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class MistakeLesson(BaseModel):
    lesson_id: int  # 0 = questions whose lesson was removed
    title: str
    open: int


class MistakeItem(BaseModel):
    id: int
    lesson_id: int
    lesson_title: str
    prompt_text: str | None
    image_url: str | None
    your_label: str | None  # None = skipped
    # No correct answer here: foundation rule 1.3.4, it is shown only once she has solved the question.
    source_exam_title: str | None
    source_position: int | None
    correct_streak: int


class MistakesOut(BaseModel):
    open_count: int
    resolved_count: int
    lessons: list[MistakeLesson]
    items: list[MistakeItem]
    # The list shows the newest ITEMS_CAP open questions; counts are always complete.
    items_capped: bool
    resolve_streak: int


class PracticeIn(BaseModel):
    lesson_ids: list[int] = Field(min_length=1, max_length=40)
    count: int = Field(ge=1, le=50)

    @field_validator("lesson_ids")
    @classmethod
    def _unique(cls, value: list[int]) -> list[int]:
        if len(set(value)) != len(value) or any(v < 0 for v in value):
            raise ValueError("كل درس مرة واحدة")
        return value
