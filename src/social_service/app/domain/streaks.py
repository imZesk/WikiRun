"""Daily streaks: consecutive UTC dates with a finished daily attempt.

A daily counts when it was played to the end: reached the target (won) or ran
out of the 5 minutes (expired); "lost" is accepted for forward compatibility.
Abandoned attempts and practice races never count.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, timedelta

completed_statuses = frozenset({"won", "lost", "expired"})


def compute_streaks(dates: Iterable[date]) -> tuple[int, int, date | None]:
    """Return (streak ending at the latest date, longest streak, latest date)."""
    ordered = sorted(set(dates))
    if not ordered:
        return 0, 0, None
    longest = run = 1
    for previous, current in zip(ordered, ordered[1:]):
        run = run + 1 if current - previous == timedelta(days=1) else 1
        longest = max(longest, run)
    return run, longest, ordered[-1]


def effective_current_streak(stored_current: int, last_daily_date: date | None, today: date) -> int:
    """Lazy reset: the streak is alive while the last completion is today or yesterday (today's daily may still be played)."""
    if last_daily_date is None or stored_current <= 0:
        return 0
    if last_daily_date >= today - timedelta(days=1):
        return stored_current
    return 0


def streak_at_risk(last_daily_date: date | None, today: date) -> bool:
    """True when the streak is alive but today's daily has not been completed yet."""
    return last_daily_date == today - timedelta(days=1)
