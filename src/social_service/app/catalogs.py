"""Static data files (countries, Spanish regions, achievements, missions, medals, themes) loaded once."""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

data_dir = Path(__file__).parent / "data"


def _load(name: str) -> Any:
    with open(data_dir / name, encoding="utf-8") as handle:
        return json.load(handle)


@dataclass(frozen=True)
class achievement_def:
    id: str
    name: str
    description: str
    tier: str
    icon: str
    xp: int
    metric: str
    target: int


@dataclass(frozen=True)
class mission_def:
    id: str
    title: str
    description: str
    metric: str
    target: int
    xp: int
    period: str  # "daily" | "weekly"


class catalog_store:
    def __init__(self) -> None:
        self.countries: list[dict] = _load("countries.json")
        self.country_by_code = {row["code"]: row for row in self.countries}
        self.regions: list[dict] = _load("regions.json")
        self.region_by_code = {row["code"]: row for row in self.regions}
        self.country_titles: frozenset[str] = frozenset(_load("country_titles.json"))
        achievements = _load("achievements.json")
        self.tier_xp: dict[str, int] = achievements["tier_xp"]
        self.achievements = [achievement_def(**row) for row in achievements["achievements"]]
        self.achievement_by_id = {row.id: row for row in self.achievements}
        missions = _load("missions.json")
        self.daily_mission_count: int = missions["daily_count"]
        self.weekly_mission_count: int = missions["weekly_count"]
        self.daily_missions = [mission_def(**row, period="daily") for row in missions["daily"]]
        self.weekly_missions = [mission_def(**row, period="weekly") for row in missions["weekly"]]
        self.mission_by_id = {row.id: row for row in self.daily_missions + self.weekly_missions}
        medals = _load("medals.json")
        self.icon_base_url: str = medals["icon_base_url"]
        self.country_flag_url: str = medals["country_flag_url"]
        self.country_flag_square_url: str = medals["country_flag_square_url"]
        self.region_flag_url: str = medals["region_flag_url"]
        self.static_medals: list[dict] = medals["static_medals"]
        self.icon_files: list[str] = medals["icon_files"]
        self.accent_palette: dict[str, str] = medals["accent_palette"]
        themes = _load("themes.json")
        self.default_theme: str = themes["default_theme"]
        self.themes: list[dict] = themes["themes"]
        self.theme_by_id: dict[str, dict] = {row["theme"]: row for row in self.themes}

    # ---- themes
    def theme_or_default(self, theme: str | None) -> str:
        """Events written before themes existed (or with an unknown theme) count as the general daily."""
        return theme if theme in self.theme_by_id else self.default_theme

    def theme_label(self, theme: str | None) -> str:
        return self.theme_by_id[self.theme_or_default(theme)]["label"]

    # ---- geo
    def icon_url(self, icon: str) -> str:
        # plain names live under icon_base_url (/medals/); an absolute path ("/images/...") is served as is
        base = "" if icon.startswith("/") else self.icon_base_url
        return f"{base}{icon}.svg"

    def country_view(self, code: str | None) -> dict | None:
        row = self.country_by_code.get(code or "")
        if row is None:
            return None
        return {
            "code": row["code"],
            "name": row["name_en"],
            "name_es": row["name_es"],
            "flag_url": self.country_flag_url.format(code=row["code"].lower()),
            "flag_square_url": self.country_flag_square_url.format(code=row["code"].lower()),
        }

    def region_view(self, code: str | None) -> dict | None:
        row = self.region_by_code.get(code or "")
        if row is None:
            return None
        return {"code": row["code"], "name": row["name"], "kind": row["kind"], "flag_url": self.region_flag_url.format(code=row["code"].lower())}

    def is_country_title(self, title: str | None) -> bool:
        return bool(title) and title.replace("_", " ") in self.country_titles


@lru_cache
def get_catalogs() -> catalog_store:
    return catalog_store()


def validate_location(country_code: str | None, region_code: str | None, *, country_required: bool = True) -> tuple[str | None, str | None]:
    """Normalise and validate (country_code, region_code); raises ValueError with a user-facing message."""
    catalogs = get_catalogs()
    country = country_code.strip().upper() if isinstance(country_code, str) and country_code.strip() else None
    region = region_code.strip().upper() if isinstance(region_code, str) and region_code.strip() else None
    if country is None:
        if country_required:
            raise ValueError("country_code is required")
        if region is not None:
            raise ValueError("region_code requires country_code ES")
        return None, None
    if country not in catalogs.country_by_code:
        raise ValueError("country_code must be an ISO 3166-1 alpha-2 code")
    if country == "ES":
        if region is None:
            raise ValueError("region_code is required when country_code is ES")
        if region not in catalogs.region_by_code:
            raise ValueError("region_code must be one of the 19 ISO 3166-2:ES autonomous communities / cities")
    elif region is not None:
        raise ValueError("region_code must be null unless country_code is ES")
    return country, region
