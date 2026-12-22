from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

VideoSource = Literal["zoom", "zoom_link", "youtube", "drive", "bunny", "cfstream", "other"]


class AdminVideoOut(BaseModel):
    """A lesson's video as the admin sees it (badges on /admin/lessons)."""

    source: VideoSource | None
    tracked: bool  # false: «الفيديو ده مش هيتحسبله مشاهدة ولا نقط»
    zoom_topic: str | None = None
    duration_s: int | None = None
    size_bytes: int | None = None
    missing: bool = False  # «التسجيل اتمسح من Zoom»


class ZoomPickIn(BaseModel):
    meeting_uuid: str = Field(min_length=4, max_length=120)
    file_id: str = Field(min_length=4, max_length=120)


class ZoomRecordingOut(BaseModel):
    meeting_uuid: str
    file_id: str
    topic: str
    start_time: datetime | None
    duration_s: int
    size_bytes: int
    recording_type: str


class ZoomRecordingsQuery(BaseModel):
    date_from: date | None = None
    date_to: date | None = None
    q: str | None = Field(default=None, max_length=100)


class ZoomMatchIn(BaseModel):
    url: str = Field(min_length=10, max_length=800)


class ZoomStatusOut(BaseModel):
    configured: bool  # the three ZOOM_* values are set on the server
    connected: bool | None  # None: not tested in this request
