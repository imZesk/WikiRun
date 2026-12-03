"""Request / response schemas for the private /internal REST API (snake_case JSON)."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator

title_field = Field(min_length=1, max_length=300)


class error_response(BaseModel):
    status_code: int
    error: str
    message: str


class health_response(BaseModel):
    status: Literal["ok", "degraded"]
    candidate_count: int
    cached_articles: int
    wikipedia_reachable: bool


class article_response(BaseModel):
    title: str
    display_title: str
    revision_id: int
    html: str
    link_count: int
    source_url: str
    license: str
    license_url: str
    history_url: str


class validate_link_request(BaseModel):
    from_title: str = title_field
    to_title: str = title_field
    utc_date: date | None = None


class validate_link_response(BaseModel):
    valid: bool
    reason: str | None = None
    canonical_title: str | None = None
    display_title: str | None = None


class summary_response(BaseModel):
    title: str
    display_title: str
    description: str | None
    extract: str | None
    thumbnail_url: str | None


class generate_challenge_request(BaseModel):
    seed: str = Field(min_length=1, max_length=200)
    min_hops: int = Field(default=2, ge=1, le=6)
    max_hops: int = Field(default=4, ge=1, le=6)

    @field_validator("max_hops")
    @classmethod
    def check_bounds(cls, value: int, info) -> int:  # noqa: ANN001
        if value < info.data.get("min_hops", 1):
            raise ValueError("max_hops must be >= min_hops")
        return value


class generate_challenge_response(BaseModel):
    start_title: str
    target_title: str
    shortest_hops: int
    shortest_path: list[str]
    source: Literal["wikidata", "seed"]


class hint_request(BaseModel):
    current_title: str = title_field
    target_title: str = title_field
    route_titles: list[str] = Field(default_factory=list, max_length=500)
    utc_date: date | None = None


class hint_response(BaseModel):
    hint_text: str
    source: Literal["llm", "heuristic"]


class import_response(BaseModel):
    status: Literal["started", "already_running"]
