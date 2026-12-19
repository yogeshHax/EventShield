"""Activity schemas."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .event import TIME_PATTERN


class ActivityBase(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=1000)
    room: str = Field(default="Main Hall", max_length=160)
    start_time: str = Field(pattern=TIME_PATTERN)
    end_time: str = Field(pattern=TIME_PATTERN)
    priority: str = Field(default="high", pattern=r"^(critical|high|medium|low)$")
    expected_attendance: int = Field(default=50, ge=0, le=500_000)

    @field_validator("name", "room")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def check_times(self) -> "ActivityBase":
        if self.end_time <= self.start_time:
            raise ValueError("Activity end time must be after its start time")
        return self


class ActivityCreate(ActivityBase):
    pass


class ActivityUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    room: str | None = Field(default=None, max_length=160)
    start_time: str | None = Field(default=None, pattern=TIME_PATTERN)
    end_time: str | None = Field(default=None, pattern=TIME_PATTERN)
    priority: str | None = Field(default=None, pattern=r"^(critical|high|medium|low)$")
    expected_attendance: int | None = Field(default=None, ge=0, le=500_000)


class ActivityOut(ActivityBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    duration_minutes: int = 0
