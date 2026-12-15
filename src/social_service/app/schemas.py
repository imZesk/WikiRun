"""Request bodies (pydantic). Responses are plain dicts built in app/views.py (documented in README)."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _uuid_text(value: str) -> str:
    return str(uuid.UUID(str(value)))


class event_envelope(BaseModel):
    event_id: str
    event_type: str = Field(min_length=1, max_length=40)
    occurred_at: datetime | None = None
    payload: dict = Field(default_factory=dict)

    @field_validator("event_id")
    @classmethod
    def _check_id(cls, value: str) -> str:
        return _uuid_text(value)


class user_registered_payload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    user_id: str
    nickname: str = Field(min_length=1, max_length=20)
    country_code: str | None = None
    region_code: str | None = None
    registered_at: datetime | None = None

    @field_validator("user_id")
    @classmethod
    def _check_id(cls, value: str) -> str:
        return _uuid_text(value)


class attempt_finished_payload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    attempt_id: str
    user_id: str
    nickname: str | None = Field(default=None, max_length=20)
    mode: Literal["daily", "practice"]
    status: Literal["won", "lost", "expired", "abandoned"]
    score: int = Field(default=0, ge=0)
    hops: int = Field(default=0, ge=0)
    elapsed_ms: int = Field(default=0, ge=0)
    hints_used: int = Field(default=0, ge=0)
    utc_date: date
    start_title: str = Field(default="", max_length=512)
    target_title: str = Field(default="", max_length=512)
    route_titles: list[str] = Field(default_factory=list, max_length=2000)
    finished_at: datetime
    shortest_hops: int | None = Field(default=None, ge=0)
    # themed dailies: missing (events written before themes existed) or unknown = general
    theme: str | None = Field(default="general", max_length=64)

    @field_validator("theme")
    @classmethod
    def _check_theme(cls, value: str | None) -> str:
        from app.catalogs import get_catalogs

        return get_catalogs().theme_or_default(value)

    @field_validator("attempt_id", "user_id")
    @classmethod
    def _check_ids(cls, value: str) -> str:
        return _uuid_text(value)


class arena_match_finished_payload(BaseModel):
    """One ranked (arena) match result for one human player. Unknown fields are ignored, optional ones tolerated."""

    model_config = ConfigDict(extra="ignore")

    match_id: str
    user_id: str
    nickname: str | None = Field(default=None, max_length=20)
    opponent_kind: Literal["human", "bot"] = "human"
    opponent_user_id: str | None = None
    opponent_nickname: str | None = Field(default=None, max_length=64)
    result: Literal["win", "loss", "draw"]
    reason: str | None = Field(default=None, max_length=32)
    delta: int = 0
    display_before: int | None = None
    display_after: int | None = None
    rank_id: str | None = Field(default=None, max_length=32)
    rank_before_id: str | None = Field(default=None, max_length=32)
    placement_left: int | None = None
    clicks: int = Field(default=0, ge=0)
    finished_at: datetime | None = None

    @field_validator("match_id", "user_id")
    @classmethod
    def _check_ids(cls, value: str) -> str:
        return _uuid_text(value)


class profile_patch(BaseModel):
    """PATCH /me/profile: every field optional; send null to clear display_name/bio/favorite_article."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=32)
    bio: str | None = Field(default=None, max_length=280)
    accent_color: str | None = None
    country_code: str | None = None
    region_code: str | None = None
    favorite_article: str | None = Field(default=None, max_length=255)
    showcase_medals: list[str] | None = Field(default=None, max_length=6)


class verified_patch(BaseModel):
    is_verified: bool
