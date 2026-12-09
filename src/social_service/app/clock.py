"""Single source of "now" (UTC) so tests can move across UTC days."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

_override: datetime | None = None


def utc_now() -> datetime:
    return _override if _override is not None else datetime.now(UTC)


def utc_today() -> date:
    return utc_now().date()


def set_now(value: datetime | None) -> None:
    """Tests only: freeze the clock (None restores real time)."""
    global _override
    _override = value.astimezone(UTC) if value is not None and value.tzinfo else (value.replace(tzinfo=UTC) if value else None)


def week_key(day: date) -> str:
    iso = day.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def next_midnight(day: date) -> datetime:
    return datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=UTC)


def next_week_start(day: date) -> datetime:
    return datetime.combine(day + timedelta(days=7 - day.weekday()), datetime.min.time(), tzinfo=UTC)
