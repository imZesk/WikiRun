"""Idempotent processing of game_service domain events (outbox pattern, at-least-once delivery)."""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalogs import get_catalogs, validate_location
from app.clock import utc_now
from app.domain.progression import (
    add_activity,
    advance_missions,
    ensure_profile,
    evaluate_achievements,
    grant_xp,
    lock_stats,
    reward_log,
)
from app.domain.streaks import completed_statuses, compute_streaks
from app.models import daily_completion, processed_event, race_result
from app.schemas import attempt_finished_payload, event_envelope, user_registered_payload

logger = logging.getLogger("social_service.events")

xp_daily_completed = 50
xp_daily_won = 100
xp_practice_won = 25
early_bird_slots = 10
podium_size = 3


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def process_event(session: Session, envelope: event_envelope) -> dict:
    """Apply one event inside the caller's transaction. The processed_event row is written first, so a concurrent
    duplicate fails on the primary key and nothing is applied twice."""
    if session.get(processed_event, envelope.event_id) is not None:
        return {"status": "duplicate", "event_id": envelope.event_id}
    marker = processed_event(event_id=envelope.event_id, event_type=envelope.event_type,
                             occurred_at=envelope.occurred_at, processed_at=utc_now(), outcome="processed")
    session.add(marker)
    try:
        with session.begin_nested():
            session.flush()
    except IntegrityError:
        return {"status": "duplicate", "event_id": envelope.event_id}

    if envelope.event_type == "user_registered":
        result = _on_user_registered(session, user_registered_payload.model_validate(envelope.payload))
    elif envelope.event_type == "attempt_finished":
        result = _on_attempt_finished(session, attempt_finished_payload.model_validate(envelope.payload))
    else:
        marker.outcome = "ignored"
        result = {"status": "ignored"}
    marker.outcome = result.get("status", "processed")
    result["event_id"] = envelope.event_id
    return result


def _on_user_registered(session: Session, payload: user_registered_payload) -> dict:
    now = utc_now()
    try:
        country, region = validate_location(payload.country_code, payload.region_code, country_required=False)
    except ValueError:
        logger.warning("user_registered_bad_location", extra={"user_id": payload.user_id})
        country, region = None, None
    ensure_profile(session, payload.user_id, payload.nickname, country_code=country, region_code=region,
                   created_at=_as_utc(payload.registered_at) if payload.registered_at else None, now=now)
    return {"status": "processed"}


def _on_attempt_finished(session: Session, payload: attempt_finished_payload) -> dict:
    catalogs = get_catalogs()
    now = utc_now()
    finished_at = _as_utc(payload.finished_at)
    if session.get(race_result, payload.attempt_id) is not None:
        # same attempt re-emitted under another event_id: still apply nothing twice
        return {"status": "duplicate"}
    ensure_profile(session, payload.user_id, payload.nickname, now=now)
    stats = lock_stats(session, payload.user_id)
    log = reward_log(stats)

    won = payload.status == "won"
    completed = payload.status in completed_statuses
    is_daily = payload.mode == "daily"
    target_is_country = catalogs.is_country_title(payload.target_title)
    flags: dict[str, bool] = {}

    stats.races_total += 1
    stats.total_clicks += payload.hops
    stats.total_time_ms += payload.elapsed_ms
    stats.hints_used_total += payload.hints_used
    if is_daily:
        stats.daily_played += 1
    else:
        stats.practice_played += 1
    if won:
        if is_daily:
            stats.daily_won += 1
        else:
            stats.practice_won += 1
        stats.best_score = max(stats.best_score, payload.score)
        stats.fastest_win_ms = payload.elapsed_ms if stats.fastest_win_ms is None else min(stats.fastest_win_ms, payload.elapsed_ms)
        stats.fewest_hops_win = payload.hops if stats.fewest_hops_win is None else min(stats.fewest_hops_win, payload.hops)
        stats.hops_won_total += payload.hops
        if payload.hints_used == 0:
            stats.no_hint_wins += 1
        if target_is_country:
            stats.country_target_wins += 1
        flags["win_under_60s"] = payload.elapsed_ms < 60_000
        flags["win_under_30s"] = payload.elapsed_ms < 30_000
        flags["win_max_3_hops"] = payload.hops <= 3
        flags["win_shortest"] = payload.shortest_hops is not None and payload.hops <= payload.shortest_hops

    daily_rank: int | None = None
    new_daily_completion = False
    if is_daily and completed and session.get(daily_completion, (payload.user_id, payload.utc_date)) is None:
        new_daily_completion = True
        daily_rank = 1 + (session.scalar(select(func.count()).select_from(daily_completion).where(
            daily_completion.utc_date == payload.utc_date, daily_completion.finished_at < finished_at)) or 0)
        flags["early_bird"] = daily_rank <= early_bird_slots
        if won:
            better = session.scalar(select(func.count()).select_from(daily_completion).where(
                daily_completion.utc_date == payload.utc_date,
                daily_completion.status == "won",
                (daily_completion.score > payload.score)
                | ((daily_completion.score == payload.score) & (daily_completion.elapsed_ms < payload.elapsed_ms)),
            )) or 0
            flags["top_3_daily"] = better < podium_size
        session.add(daily_completion(user_id=payload.user_id, utc_date=payload.utc_date, attempt_id=payload.attempt_id,
                                     status=payload.status, score=payload.score, hops=payload.hops,
                                     elapsed_ms=payload.elapsed_ms, finished_at=finished_at))
        session.flush()
        stats.daily_completed += 1
        _refresh_streak(session, stats, finished_at)
        grant_xp(session, stats, xp_daily_completed, "daily_completed", finished_at, log)

    if won and is_daily:
        grant_xp(session, stats, xp_daily_won + payload.score // 10, "daily_won", finished_at, log)
        if new_daily_completion:
            add_activity(session, payload.user_id, "won_daily",
                         {"utc_date": payload.utc_date.isoformat(), "score": payload.score, "hops": payload.hops,
                          "elapsed_ms": payload.elapsed_ms, "rank": daily_rank, "current_daily_streak": stats.current_daily_streak},
                         finished_at)
    elif won:
        grant_xp(session, stats, xp_practice_won, "practice_won", finished_at, log)

    visited = [title for title in payload.route_titles if title != payload.start_title]
    signals = {
        "daily_completed": int(new_daily_completion),
        "daily_won": int(won and is_daily),
        "wins": int(won),
        "practice_win_max_5_hops": int(won and not is_daily and payload.hops <= 5),
        "win_no_hints": int(won and payload.hints_used == 0),
        "win_under_90s": int(won and payload.elapsed_ms < 90_000),
        "practice_played": int(not is_daily and payload.status != "abandoned"),
        "visited_country": int(any(catalogs.is_country_title(title) for title in visited)),
        "clicks": payload.hops,
    }
    # a daily race belongs to its challenge date: yesterday's daily finished just after UTC midnight must not complete
    # today's "finish today's daily" mission (practice races count on the day they finish)
    mission_day = payload.utc_date if is_daily else finished_at.date()
    advance_missions(session, payload.user_id, signals, mission_day, finished_at, log)
    evaluate_achievements(session, stats, finished_at, log, flags)
    stats.updated_at = now

    rewards = log.as_dict(stats)
    rewards["current_daily_streak"] = stats.current_daily_streak
    rewards["longest_daily_streak"] = stats.longest_daily_streak
    rewards["daily_rank"] = daily_rank
    session.add(race_result(
        attempt_id=payload.attempt_id, user_id=payload.user_id, mode=payload.mode, status=payload.status,
        score=payload.score, hops=payload.hops, elapsed_ms=payload.elapsed_ms, hints_used=payload.hints_used,
        utc_date=payload.utc_date, start_title=payload.start_title, target_title=payload.target_title,
        route_titles=list(payload.route_titles), finished_at=finished_at, xp_gained=log.xp_gained, rewards=rewards,
    ))
    session.flush()
    return {"status": "processed", "rewards": rewards}


def _refresh_streak(session: Session, stats, at: datetime) -> None:  # noqa: ANN001
    dates: list[date] = list(session.scalars(select(daily_completion.utc_date).where(daily_completion.user_id == stats.user_id)))
    current, longest, last = compute_streaks(dates)
    previous_longest = stats.longest_daily_streak
    stats.current_daily_streak, stats.last_daily_date = current, last
    stats.longest_daily_streak = max(previous_longest, longest)
    if stats.longest_daily_streak > previous_longest and stats.longest_daily_streak >= 2:
        add_activity(session, stats.user_id, "new_streak_record", {"longest_daily_streak": stats.longest_daily_streak}, at)
