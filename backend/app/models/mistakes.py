"""«أخطائي» (SPEC §7, design Student-Mistakes): every bank question a student got wrong or skipped in a
graded basic / mock exam, until she answers it right twice in a row in her own practice quizzes."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin

RESOLVE_STREAK = 2  # SPEC §7: "streak 2 → resolved"


class StudentMistake(Base, TimestampMixin):
    __tablename__ = "student_mistakes"
    __table_args__ = (
        UniqueConstraint("user_id", "bank_question_id", name="uq_student_mistakes_user_question"),
        Index("ix_student_mistakes_user_open", "user_id", "resolved_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    bank_question_id: Mapped[int] = mapped_column(ForeignKey("bank_questions.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[int | None] = mapped_column(ForeignKey("lessons.id", ondelete="SET NULL"), nullable=True, index=True)
    first_attempt_id: Mapped[int | None] = mapped_column(ForeignKey("exam_attempts.id", ondelete="SET NULL"), nullable=True)
    # Where it was last missed ("Quiz · Linear · س 7") and what she picked then (None = skipped).
    source_exam_question_id: Mapped[int | None] = mapped_column(ForeignKey("exam_questions.id", ondelete="SET NULL"), nullable=True)
    last_answer_label: Mapped[str | None] = mapped_column(String(1), nullable=True)
    correct_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
