"""XP -> level curve: level = floor(sqrt(xp / 100)) + 1, i.e. level L starts at 100 * (L - 1)^2 XP."""

from __future__ import annotations

import math


def level_for_xp(xp: int) -> int:
    xp = max(0, int(xp))
    level = math.isqrt(xp // 100) + 1
    # isqrt on the floored quotient equals floor(sqrt(xp / 100)) for integers; guard anyway
    while 100 * level * level <= xp:
        level += 1
    while level > 1 and 100 * (level - 1) * (level - 1) > xp:
        level -= 1
    return level


def level_progress(xp: int) -> dict:
    level = level_for_xp(xp)
    start = 100 * (level - 1) ** 2
    end = 100 * level**2
    return {
        "level": level,
        "xp": xp,
        "xp_into_level": xp - start,
        "xp_for_next_level": end - start,
        "level_start_xp": start,
        "next_level_xp": end,
    }
