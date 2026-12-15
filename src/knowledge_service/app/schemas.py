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


theme_name = Literal["general", "video_games", "pop_culture", "science_nature", "history_geography"]


class generate_challenge_request(BaseModel):
    seed: str = Field(min_length=1, max_length=200)
    min_hops: int = Field(default=2, ge=1, le=6)
    max_hops: int = Field(default=4, ge=1, le=6)
    theme: theme_name = "general"
    # false: skip the live BFS and pick straight from the theme's verified pairs (fast fallback)
    allow_live: bool = True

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
    theme: theme_name = "general"


class theme_item(BaseModel):
    theme: theme_name
    label: str
    description: str
    categories: list[str]
    candidate_count: int
    verified_pair_count: int


class themes_response(BaseModel):
    items: list[theme_item]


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


class arena_pair_request(BaseModel):
    # null = any theme
    theme: theme_name | None = None
    utc_date: date | None = None
    # fetch the target's backlinks in the background so the first proximity check is instant
    warm: bool = True


class arena_pair_response(BaseModel):
    start_title: str
    target_title: str
    shortest_hops: int
    shortest_path: list[str]
    theme: theme_name


class arena_proximity_request(BaseModel):
    title: str = title_field
    target: str = title_field
    utc_date: date | None = None


class arena_proximity_response(BaseModel):
    proximity: Literal["far", "two_clicks", "one_click", "arrived"]


class arena_bot_move_request(BaseModel):
    current_title: str = title_field
    target_title: str = title_field
    target_description: str | None = Field(default=None, max_length=600)
    visited: list[str] = Field(default_factory=list, max_length=500)
    skill: float = Field(default=0.5, ge=0.0, le=1.0)
    utc_date: date | None = None


class arena_bot_move_response(BaseModel):
    choice: str
    reason: str
    source: Literal["llm", "fallback", "direct"]
