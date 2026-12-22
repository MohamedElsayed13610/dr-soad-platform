from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import HttpUrlStr
from app.schemas.lesson_video import AdminVideoOut, ZoomPickIn

Accent = Literal["blue", "navy", "sky", "teal", "gold", "violet", "rose"]
MaterialTypeL = Literal["pdf", "link", "file"]
TrackL = Literal["est", "sat"]
StageL = Literal["basics", "advanced"]


# ---------------------------------------------------------------- admin: course list/detail ----

class AdminCourseOut(BaseModel):
    id: int
    title: str
    track: TrackL
    stage: StageL
    accent: str
    is_published: bool
    lesson_count: int
    student_count: int


class CourseIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    subtitle: str = Field(default="", max_length=255)
    description: str = Field(default="", max_length=5000)
    track: TrackL = "est"
    stage: StageL = "basics"
    accent: Accent = "blue"
    cover_file_id: str | None = None
    is_published: bool = False


class CoursePatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    subtitle: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    track: TrackL | None = None
    stage: StageL | None = None
    accent: Accent | None = None
    cover_file_id: str | None = None
    is_published: bool | None = None


class AdminMaterialOut(BaseModel):
    id: int
    title: str
    material_type: MaterialTypeL
    url: str | None
    file_id: str | None
    is_downloadable: bool
    position: int


class AdminLessonOut(BaseModel):
    id: int
    title: str
    description: str
    duration_minutes: int
    recording_url: str | None
    position: int
    is_preview: bool
    materials: list[AdminMaterialOut] = Field(default_factory=list)
    video: AdminVideoOut | None = None


class AdminSectionOut(BaseModel):
    id: int
    title: str
    position: int
    lessons: list[AdminLessonOut] = Field(default_factory=list)


class AdminCourseDetail(BaseModel):
    id: int
    title: str
    subtitle: str
    description: str
    track: TrackL
    stage: StageL
    accent: str
    cover_file_id: str | None
    cover_url: str | None
    is_published: bool
    student_count: int
    lesson_count: int
    sections: list[AdminSectionOut] = Field(default_factory=list)


class CourseDeletePreview(BaseModel):
    sections: int
    lessons: int
    materials: int
    enrollments: int
    exams: int
    live_sessions: int
    students_with_progress: int


class CourseStudentRow(BaseModel):
    student_id: int
    full_name: str
    student_code: str | None
    source: Literal["direct", "group"]
    source_label: str
    progress: int


# ------------------------------------------------------------------------- sections/lessons ----

class SectionIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)


class LessonIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=5000)
    duration_minutes: int = Field(default=20, ge=1, le=600)
    recording_url: HttpUrlStr | None = Field(default=None, max_length=800)
    # A Zoom cloud recording from the picker (replaces recording_url; checked against Zoom).
    zoom: ZoomPickIn | None = None
    is_preview: bool = False


class LessonPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=5000)
    duration_minutes: int | None = Field(default=None, ge=1, le=600)
    recording_url: HttpUrlStr | None = Field(default=None, max_length=800)
    # Set: link this Zoom recording. Sending recording_url (even null) without zoom unlinks it.
    zoom: ZoomPickIn | None = None
    is_preview: bool | None = None


class MaterialIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    material_type: MaterialTypeL = "link"
    url: HttpUrlStr | None = Field(default=None, max_length=1000)
    file_id: str | None = None
    is_downloadable: bool = True


class MaterialPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    is_downloadable: bool | None = None


class OrderIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=200)


# --------------------------------------------------------------------------------- student ----

class CourseCard(BaseModel):
    id: int
    title: str
    subtitle: str
    track: TrackL
    stage: StageL
    accent: str
    cover_url: str | None
    progress: int
    lesson_count: int
    completed_count: int


class StudentLessonSummary(BaseModel):
    id: int
    title: str
    duration_minutes: int
    completed: bool
    is_preview: bool
    has_recording: bool
    materials_count: int


class StudentSectionOut(BaseModel):
    id: int
    title: str
    lessons: list[StudentLessonSummary]


class CourseDetailOut(BaseModel):
    course: CourseCard
    sections: list[StudentSectionOut]


class WatchOut(BaseModel):
    """A student's watch of one lesson (services/lesson_watch.py)."""

    tracked: bool  # the player's heartbeat counts toward completion
    completed: bool
    completed_now: bool = False  # this request completed it (the "+N" burst)
    max_position_s: float  # furthest credited point: a first watch can't seek past it
    last_position_s: float  # resume point / «واقف عند»
    watched_s: float
    required_s: float  # 90 % of the duration
    # R3: what this heartbeat's completion earned (the "+N" burst), the new group total, and the
    # sticker it unlocked («فتحت ستيكر …»), if any.
    points_awarded: int = 0
    points_total: int | None = None
    sticker: str | None = None


class WatchPingIn(BaseModel):
    position_s: float = Field(ge=0, le=86_400)
    duration_s: float | None = Field(default=None, gt=0, le=86_400)


class LessonCardOut(BaseModel):
    """One notebook on the student's «الدروس» page (design v2 Lessons.dc.html)."""

    id: int
    number: int
    title: str
    unit: str
    duration_minutes: int
    state: Literal["new", "mid", "done"]
    position_s: float
    percent: int
    counts: bool  # watching it can complete it; false for review lessons and untracked videos
    has_video: bool
    # R3: what its first full watch actually paid her (0 for one finished before R3, or while off):
    # the cover's «خدت الـ N ✓» stamp shows this, never the current setting.
    paid: int = 0


class MyLessonsOut(BaseModel):
    lessons: list[LessonCardOut]
    review: list[LessonCardOut]  # D5: Basics lessons of an Advanced student, «مراجعة»
    seen: int
    total: int
    # R3: what a lesson's first full watch earns (the notebooks' "+N" tags); 0 = off.
    lesson_points: int = 0


class StudentMaterialOut(BaseModel):
    id: int
    title: str
    material_type: MaterialTypeL
    url: str | None
    is_downloadable: bool


class RecordingOut(BaseModel):
    """What the student player gets; never the stored recording URL (services/video.py)."""

    # "stream": a Zoom cloud recording played by our own player; its source comes from
    # GET /me/lessons/{id}/playback (a signed, per-student, per-lesson link to the stream endpoint).
    kind: Literal["stream", "bunny", "cfstream", "youtube", "drive", "zoom", "other"]
    embed_url: str | None
    # For links that can't be embedded: an access-checked redirect on this API, not the link itself.
    open_url: str | None = None
    # When a signed embed URL stops working (the page refetches the lesson after that).
    expires_at: datetime | None = None
    # Zoom said the recording is gone: «التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.»
    missing: bool = False


class PlaybackOut(BaseModel):
    """The source of the lesson page's own player (Zoom recordings)."""

    src: str
    expires_at: datetime
    duration_s: int | None


class LessonDetailOut(BaseModel):
    id: int
    title: str
    description: str
    course_id: int
    course_title: str
    recording: RecordingOut | None
    materials: list[StudentMaterialOut]
    prev_id: int | None
    next_id: int | None
    number: int
    is_review: bool
    duration_minutes: int
    watch: WatchOut
    lesson_points: int = 0  # R3 (the prize pill); 0 = off
    paid: int = 0  # R3: what her first full watch of it paid (0: not yet, before R3, or while off)
