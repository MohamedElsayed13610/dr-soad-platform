"""«أخطائي» (SPEC §7, design Student-Mistakes): every question a student got wrong or skipped in a
graded basic / mock exam, until she answers it right twice in a row in her own practice quizzes.
A question in the bank is kept by its bank question; one that isn't (most mock questions) by the
exam question itself (foundation rule 1.3.3, migration 0028)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin

RESOLVE_STREAK = 2  # SPEC §7: "streak 2 → resolved"


class StudentMistake(Base, TimestampMixin):
    __tablename__ = "student_mistakes"
    __table_args__ = (
        UniqueConstraint("user_id", "bank_question_id", name="uq_student_mistakes_user_question"),
        Index("ix_student_mistakes_user_open", "user_id", "resolved_at"),
        Index(
            "uq_student_mistakes_user_exam_question", "user_id", "exam_question_id",
            unique=True, postgresql_where=text("exam_question_id IS NOT NULL"),
        ),
        CheckConstraint("bank_question_id IS NOT NULL OR exam_question_id IS NOT NULL", name="ck_student_mistakes_question"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    bank_question_id: Mapped[int | None] = mapped_column(ForeignKey("bank_questions.id", ondelete="CASCADE"), nullable=True, index=True)
    # The question itself when it isn't in the bank (bank_question_id empty).
    exam_question_id: Mapped[int | None] = mapped_column(ForeignKey("exam_questions.id", ondelete="CASCADE"), nullable=True, index=True)
    lesson_id: Mapped[int | None] = mapped_column(ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True, index=True)
    first_attempt_id: Mapped[int | None] = mapped_column(ForeignKey("exam_attempts.id", ondelete="SET NULL"), nullable=True)
    # Where it was last missed ("Quiz · Linear · س 7") and what she picked then (None = skipped).
    source_exam_question_id: Mapped[int | None] = mapped_column(ForeignKey("exam_questions.id", ondelete="SET NULL"), nullable=True)
    last_answer_label: Mapped[str | None] = mapped_column(String(1), nullable=True)
    correct_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
