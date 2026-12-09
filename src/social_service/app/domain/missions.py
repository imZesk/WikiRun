"""Missions: 3 daily missions per UTC date + 1 weekly per ISO week, chosen deterministically (same for everyone)."""

from __future__ import annotations

import hashlib
import random
from datetime import date

from app.catalogs import get_catalogs, mission_def
from app.clock import week_key


def _seeded(key: str) -> random.Random:
    return random.Random(int.from_bytes(hashlib.sha256(f"wikirun_missions:{key}".encode()).digest()[:8], "big"))


def daily_missions_for(day: date) -> list[mission_def]:
    catalogs = get_catalogs()
    pool = catalogs.daily_missions
    return _seeded(day.isoformat()).sample(pool, min(catalogs.daily_mission_count, len(pool)))


def weekly_missions_for(day: date) -> list[mission_def]:
    catalogs = get_catalogs()
    pool = catalogs.weekly_missions
    return _seeded(week_key(day)).sample(pool, min(catalogs.weekly_mission_count, len(pool)))


def active_missions(day: date) -> list[tuple[mission_def, str]]:
    """(mission, period_key) pairs active on this UTC date."""
    return [(m, day.isoformat()) for m in daily_missions_for(day)] + [(m, week_key(day)) for m in weekly_missions_for(day)]

