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
    settle_expired_missions,
)
from app.domain.streaks import completed_statuses, compute_streaks
from app.models import arena_result, daily_completion, processed_event, race_result
from app.schemas import arena_match_finished_payload, attempt_finished_payload, event_envelope, user_registered_payload

logger = logging.getLogger("social_service.events")

xp_daily_completed = 50
xp_daily_won = 100
xp_practice_won = 25
early_bird_slots = 10
podium_size = 3
# arena rank classes, lowest to highest (game_service owns the rating; social only reacts to the class it reports)
arena_rank_order = ("unranked", "stub", "start", "c_class", "b_class", "good", "a_class", "featured")
arena_good_ranks = frozenset({"good", "a_class", "featured"})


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
    elif envelope.event_type == "attempt_finished" and envelope.payload.get("mode") == "duel":
        # arena attempts are reported as arena_match_finished; a stray duel attempt must not touch stats/streaks/missions
        result = {"status": "ignored"}
    elif envelope.event_type == "attempt_finished":
        result = _on_attempt_finished(session, attempt_finished_payload.model_validate(envelope.payload))
    elif envelope.event_type == "arena_match_finished":
        result = _on_arena_match_finished(session, arena_match_finished_payload.model_validate(envelope.payload),
                                          envelope.occurred_at)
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
    # credited before the reward log starts, so this race's rewards only list what the race produced
    settle_expired_missions(session, payload.user_id, now.date(), now)
    log = reward_log(stats)

    won = payload.status == "won"
    completed = payload.status in completed_statuses
    is_daily = payload.mode == "daily"
    theme = catalogs.theme_or_default(payload.theme)
    theme_label = catalogs.theme_label(theme)
    target_is_country = catalogs.is_country_title(payload.target_title)
    flags: dict[str, bool] = {}

    stats.races_total += 1
    stats.total_clicks += payload.hops
    stats.total_time_ms += payload.elapsed_ms
    stats.hints_used_total += payload.hints_used
    if is_daily:
        stats.daily_played += 1
    elif payload.status != "abandoned":
        # practice_played counts finished practice races (practice_25/100 say "finish"); a given-up run does not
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
    first_completion_of_day = False
    # one completion per (user, UTC date, theme): every themed daily counts for the stats, a day counts once for streaks
    if is_daily and completed and session.get(daily_completion, (payload.user_id, payload.utc_date, theme)) is None:
        new_daily_completion = True
        first_completion_of_day = session.scalar(select(func.count()).select_from(daily_completion).where(
            daily_completion.user_id == payload.user_id, daily_completion.utc_date == payload.utc_date)) == 0
        same_daily = (daily_completion.utc_date == payload.utc_date) & (daily_completion.theme == theme)
        daily_rank = 1 + (session.scalar(select(func.count()).select_from(daily_completion).where(
            same_daily, daily_completion.finished_at < finished_at)) or 0)
        flags["early_bird"] = daily_rank <= early_bird_slots
        if won:
            better = session.scalar(select(func.count()).select_from(daily_completion).where(
                same_daily,
                daily_completion.status == "won",
                (daily_completion.score > payload.score)
                | ((daily_completion.score == payload.score) & (daily_completion.elapsed_ms < payload.elapsed_ms)),
            )) or 0
            flags["top_3_daily"] = better < podium_size
        session.add(daily_completion(user_id=payload.user_id, utc_date=payload.utc_date, theme=theme, attempt_id=payload.attempt_id,
                                     status=payload.status, score=payload.score, hops=payload.hops,
                                     elapsed_ms=payload.elapsed_ms, finished_at=finished_at))
        session.flush()
        stats.daily_completed += 1
        _refresh_streak(session, stats, finished_at)
        grant_xp(session, stats, xp_daily_completed, "daily_completed", finished_at, log)

    if won and is_daily:
        grant_xp(session, stats, xp_daily_won + payload.score // 10, "daily_won", finished_at, log)
        flags[f"won_{theme}_daily"] = True
        if new_daily_completion:
            add_activity(session, payload.user_id, "won_daily",
                         {"utc_date": payload.utc_date.isoformat(), "theme": theme, "theme_label": theme_label,
                          "score": payload.score, "hops": payload.hops,
                          "elapsed_ms": payload.elapsed_ms, "rank": daily_rank, "current_daily_streak": stats.current_daily_streak},
                         finished_at)
    elif won:
        grant_xp(session, stats, xp_practice_won, "practice_won", finished_at, log)

    visited = [title for title in payload.route_titles if title != payload.start_title]
    signals = {
        "daily_completed": int(new_daily_completion),
        # first finished daily of that UTC day, whatever the theme ("complete the daily on N different days")
        "daily_day_completed": int(first_completion_of_day),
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
    rewards["theme"] = theme
    rewards["theme_label"] = theme_label
    session.add(race_result(
        attempt_id=payload.attempt_id, user_id=payload.user_id, mode=payload.mode, theme=theme, status=payload.status,
        score=payload.score, hops=payload.hops, elapsed_ms=payload.elapsed_ms, hints_used=payload.hints_used,
        utc_date=payload.utc_date, start_title=payload.start_title, target_title=payload.target_title,
        route_titles=list(payload.route_titles), finished_at=finished_at, xp_gained=log.xp_gained, rewards=rewards,
    ))
    session.flush()
    return {"status": "processed", "rewards": rewards}


def _rank_index(rank_id: str | None) -> int | None:
    return arena_rank_order.index(rank_id) if rank_id in arena_rank_order else None


def _on_arena_match_finished(session: Session, payload: arena_match_finished_payload, occurred_at: datetime | None) -> dict:
    """Ranked match result: feed items, arena achievements and the weekly arena mission. Never touches race stats,
    daily completions or streaks, and grants no per-match XP (only achievement/mission rewards)."""
    now = utc_now()
    finished_at = _as_utc(payload.finished_at or occurred_at or now)
    if session.get(arena_result, (payload.match_id, payload.user_id)) is not None:
        # same match re-emitted under another event_id
        return {"status": "duplicate"}
    ensure_profile(session, payload.user_id, payload.nickname, now=now)
    stats = lock_stats(session, payload.user_id)
    settle_expired_missions(session, payload.user_id, now.date(), now)
    log = reward_log(stats)

    won = payload.result == "win"
    vs_bot = payload.opponent_kind == "bot"
    opponent_nickname = payload.opponent_nickname or ("wikibot" if vs_bot else None)
    if won:
        add_activity(session, payload.user_id, "arena_won",
                     {"match_id": payload.match_id, "opponent_kind": payload.opponent_kind,
                      "opponent_nickname": opponent_nickname, "delta": payload.delta}, finished_at)

    rank_after, rank_before = _rank_index(payload.rank_id), _rank_index(payload.rank_before_id)
    # placement finished (unranked -> a class) or a class promotion; demotions and unknown ids stay silent
    if rank_after is not None and rank_before is not None and rank_after > rank_before and payload.rank_id != "unranked":
        add_activity(session, payload.user_id, "arena_rank_up",
                     {"match_id": payload.match_id, "rank_id": payload.rank_id, "rank_before_id": payload.rank_before_id,
                      "placement": payload.rank_before_id == "unranked"}, finished_at)

    flags = {
        "arena_won": won,
        "arena_beat_bot": won and vs_bot,
        "arena_rank_good": payload.rank_id in arena_good_ranks,
        "arena_rank_featured": payload.rank_id == "featured",
    }
    advance_missions(session, payload.user_id, {"arena_played": 1}, finished_at.date(), finished_at, log)
    evaluate_achievements(session, stats, finished_at, log, flags)
    stats.updated_at = now

    rewards = log.as_dict(stats)
    session.add(arena_result(match_id=payload.match_id, user_id=payload.user_id, opponent_kind=payload.opponent_kind,
                             opponent_nickname=opponent_nickname, result=payload.result, delta=payload.delta,
                             rank_id=payload.rank_id, finished_at=finished_at, xp_gained=log.xp_gained, rewards=rewards))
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
