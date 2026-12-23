"""Attempt report (SPEC §6.4, design Result): everything the result screen draws, after grading."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

QuestionResultL = Literal["correct", "wrong", "skipped"]


class ReportLesson(BaseModel):
    key: str  # "l<lesson id>" or "t:<topic>" for hand-made questions without a lesson
    lesson_id: int | None
    name: str
    correct: int
    wrong: int
    skipped: int
    total: int
    percentage: int


class ReportChoice(BaseModel):
    id: int
    label: str
    text: str | None


class ReportQuestion(BaseModel):
    id: int
    position: int
    lesson_key: str
    lesson_name: str
    prompt_text: str | None
    image_url: str | None
    choices: list[ReportChoice]
    selected_choice_id: int | None
    correct_choice_id: int | None
    result: QuestionResultL
    points: int
    explanation_text: str
    explanation_image_url: str | None
    # PHASE-R R6 «بالصعوبة».
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class AttemptReport(BaseModel):
    attempt_id: int
    exam_id: int
    exam_title: str
    exam_kind: str
    course_stage: str | None
    student_name: str
    submitted_at: datetime | None
    score_points: int
    total_points: int
    percentage: int
    passed: bool
    correct: int
    wrong: int
    skipped: int
    total: int
    # Mock exams (SPEC §6.2): correct × per_correct + base, capped at max.
    scaled_score: int | None
    scaled_base: int
    scaled_per_correct: int
    scaled_max: int
    # Rounded average of every graded attempt on this exam ("Above average" badge).
    exam_average: int | None
    # PHASE-R R6, the report's hero (design v2 Exams `report`): time used, and where she stands in her
    # group on this exam (each member's best graded attempt; aggregates only, no names).
    time_used_s: int | None = None
    duration_minutes: int = 0
    group_rank: int | None = None
    group_size: int | None = None
    group_average: int | None = None
    # Wrong or skipped bank questions that went to «أخطائي» (SPEC §7).
    mistakes_added: int
    lessons: list[ReportLesson]
    questions: list[ReportQuestion]
