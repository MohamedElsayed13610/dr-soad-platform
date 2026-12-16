"""Question bank (SPEC §5, design Admin-Bank): questions by lesson (lesson = topic), reused by the
exam builders of P3/P4. Numeric (SAT grid-in) answers are P8: the type and `accepted_answers`
exist now, unused."""

from __future__ import annotations

from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.courses import CourseTrack
from app.models.exams import ChoiceLabel, Difficulty

if TYPE_CHECKING:
    from app.models.courses import Lesson


class BankQuestionType(str, Enum):
    mcq = "mcq"
    numeric = "numeric"


class BankSourceKind(str, Enum):
    basic = "basic"
    real_exam = "real_exam"


class BankQuestion(Base, TimestampMixin):
    __tablename__ = "bank_questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    academy_id: Mapped[int] = mapped_column(ForeignKey("academies.id", ondelete="RESTRICT"), index=True)
    # A deleted lesson leaves its questions without a lesson (listed apart), never deletes them.
    lesson_id: Mapped[int | None] = mapped_column(ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True, index=True)
    track: Mapped[CourseTrack] = mapped_column(SQLEnum(CourseTrack, name="course_track"), index=True)
    question_type: Mapped[BankQuestionType] = mapped_column(
        SQLEnum(BankQuestionType, name="bank_question_type"), default=BankQuestionType.mcq, server_default=BankQuestionType.mcq.value
    )
    prompt_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    image_file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="RESTRICT"), nullable=True)
    difficulty: Mapped[Difficulty] = mapped_column(SQLEnum(Difficulty, name="difficulty"), default=Difficulty.medium, index=True)
    explanation_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    explanation_image_file_id: Mapped[str | None] = mapped_column(ForeignKey("files.id", ondelete="RESTRICT"), nullable=True)
    source_kind: Mapped[BankSourceKind] = mapped_column(
        SQLEnum(BankSourceKind, name="bank_source_kind"), default=BankSourceKind.basic, server_default=BankSourceKind.basic.value, index=True
    )
    source_label: Mapped[str] = mapped_column(String(120), default="", server_default="")
    source_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    accepted_answers: Mapped[list | None] = mapped_column(JSON, nullable=True)  # P8 (numeric)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", index=True)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    lesson: Mapped["Lesson | None"] = relationship()
    choices: Mapped[list["BankChoice"]] = relationship(
        back_populates="question", cascade="all, delete-orphan", order_by="BankChoice.label"
    )


class BankChoice(Base):
    __tablename__ = "bank_choices"
    __table_args__ = (UniqueConstraint("question_id", "label", name="uq_bank_choice_question_label"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("bank_questions.id", ondelete="CASCADE"), index=True)
    label: Mapped[ChoiceLabel] = mapped_column(SQLEnum(ChoiceLabel, name="choice_label"))
    text: Mapped[str] = mapped_column(Text, default="", server_default="")
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")

    question: Mapped[BankQuestion] = relationship(back_populates="choices")
