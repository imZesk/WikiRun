"""Follows, feed, player directory and leaderboards."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalogs import get_catalogs
from app.clock import utc_now, utc_today
from app.db import get_session
from app.deps import current_profile, optional_user_id
from app.domain.progression import add_activity, advance_missions, evaluate_achievements, lock_stats
from app.models import activity, daily_completion, follow, profile, user_stats
from app.routers.common import activity_page, max_page_size, profile_or_404, summaries
from app.views import iso

social_router = APIRouter(prefix="/internal", tags=["social"])


# ---- follows

@social_router.post("/follows/{nickname}")
def follow_player(nickname: str, me: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    target = profile_or_404(session, nickname)
    if target.user_id == me.user_id:
        raise HTTPException(status_code=422, detail="you cannot follow yourself")
    created = session.get(follow, (me.user_id, target.user_id)) is None
    if created:
        now = utc_now()
        # concurrent double-clicks race on the primary key: the loser simply sees "already following" (no 500)
        try:
            with session.begin_nested():
                session.add(follow(follower_id=me.user_id, followee_id=target.user_id, created_at=now))
                session.flush()
        except IntegrityError:
            created = False
    if created:
        # A re-follow after an unfollow is not "a new player": no second feed item and no mission progress
        # (otherwise follow/unfollow loops would farm the "follow a new player" missions).
        followed_before = session.scalar(select(activity.activity_id).where(
            activity.user_id == me.user_id, activity.kind == "followed",
            activity.payload["followee_user_id"].as_string() == target.user_id).limit(1)) is not None
        if not followed_before:
            add_activity(session, me.user_id, "followed", {"followee_user_id": target.user_id, "followee_nickname": target.nickname}, now)
            advance_missions(session, me.user_id, {"followed": 1}, now.date(), now, None)
        # lock both stats rows in a fixed order: A->B and B->A follows at the same time must not deadlock
        locked = {user_id: lock_stats(session, user_id) for user_id in sorted((me.user_id, target.user_id))}
        evaluate_achievements(session, locked[me.user_id], now, None)
        evaluate_achievements(session, locked[target.user_id], now, None)
    is_friend = session.get(follow, (target.user_id, me.user_id)) is not None
    return {"nickname": target.nickname, "is_following": True, "is_friend": is_friend, "created": created}


@social_router.delete("/follows/{nickname}")
def unfollow_player(nickname: str, me: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    target = profile_or_404(session, nickname)
    existing = session.get(follow, (me.user_id, target.user_id))
    if existing is not None:
        session.delete(existing)
        session.flush()
    return {"nickname": target.nickname, "is_following": False, "is_friend": False, "deleted": existing is not None}


@social_router.get("/feed")
def get_feed(
    limit: int = Query(default=20, ge=1, le=max_page_size),
    before: int | None = Query(default=None, ge=1),
    me: profile = Depends(current_profile),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    followees = list(session.scalars(select(follow.followee_id).where(follow.follower_id == me.user_id)))
    return activity_page(session, [me.user_id, *followees], limit, before)


# ---- discovery

def _effective_streak_column(today: date):  # noqa: ANN202
    return case((user_stats.last_daily_date >= today - timedelta(days=1), user_stats.current_daily_streak), else_=0)


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@social_router.get("/players")
def list_players(
    query: str | None = Query(default=None, max_length=40),
    country_code: str | None = Query(default=None, min_length=2, max_length=2),
    sort: str = Query(default="xp", pattern="^(xp|streak|recent)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=max_page_size),
    viewer_id: str | None = Depends(optional_user_id),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    streak = _effective_streak_column(utc_today())
    base = select(profile).outerjoin(user_stats, user_stats.user_id == profile.user_id)
    if query and query.strip():
        pattern = f"%{_escape_like(query.strip().lower())}%"
        base = base.where(or_(profile.nickname_key.like(pattern, escape="\\"),
                              func.lower(func.coalesce(profile.display_name, "")).like(pattern, escape="\\")))
    if country_code:
        base = base.where(profile.country_code == country_code.upper())
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    order = {
        "xp": (func.coalesce(user_stats.xp, 0).desc(), profile.nickname_key),
        "streak": (func.coalesce(streak, 0).desc(), func.coalesce(user_stats.xp, 0).desc(), profile.nickname_key),
        "recent": (profile.created_at.desc(), profile.nickname_key),
    }[sort]
    rows = list(session.scalars(base.order_by(*order).offset((page - 1) * page_size).limit(page_size)))
    cards = summaries(session, rows)
    following = set()
    if viewer_id and rows:
        following = set(session.scalars(select(follow.followee_id).where(
            follow.follower_id == viewer_id, follow.followee_id.in_([row.user_id for row in rows]))))
    items = [{**cards[row.user_id], "is_following": row.user_id in following, "created_at": iso(row.created_at)} for row in rows]
    return {"total": total, "page": page, "page_size": page_size, "sort": sort, "items": items}


def _ranked(session: Session, value_column, extra_order, limit: int, value_name: str) -> dict:  # noqa: ANN001
    rows = session.execute(select(profile, user_stats, value_column.label("value")).join(user_stats, user_stats.user_id == profile.user_id)
                           .where(value_column > 0).order_by(value_column.desc(), *extra_order, profile.nickname_key).limit(limit)).all()
    cards = summaries(session, [row[0] for row in rows])
    items, rank, previous = [], 0, None
    for index, (owner, stats, value) in enumerate(rows, start=1):
        if value != previous:
            rank, previous = index, value
        items.append({"rank": rank, value_name: int(value), "player": cards[owner.user_id],
                      "longest_daily_streak": stats.longest_daily_streak, "xp": stats.xp, "level": stats.level})
    return {"items": items}


@social_router.get("/leaderboards/streaks")
def leaderboard_streaks(
    order: str = Query(default="current", pattern="^(current|longest)$"),
    limit: int = Query(default=50, ge=1, le=100),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    today = utc_today()
    column = _effective_streak_column(today) if order == "current" else user_stats.longest_daily_streak
    result = _ranked(session, column, (user_stats.longest_daily_streak.desc(),), limit, "streak")
    return {"order": order, "utc_date": today.isoformat(), **result}


@social_router.get("/leaderboards/xp")
def leaderboard_xp(limit: int = Query(default=50, ge=1, le=100), session: Session = Depends(get_session, scope="function")) -> dict:
    return _ranked(session, user_stats.xp, (), limit, "value")


@social_router.get("/leaderboards/wins")
def leaderboard_wins(limit: int = Query(default=50, ge=1, le=100), session: Session = Depends(get_session, scope="function")) -> dict:
    return _ranked(session, user_stats.daily_won + user_stats.practice_won, (user_stats.daily_won.desc(),), limit, "value")


@social_router.get("/leaderboards/today_finishers")
def today_finishers(
    utc_date: date | None = Query(default=None),
    theme: str = Query(default="general", pattern="^(general|video_games|pop_culture|science_nature|history_geography)$"),
    limit: int = Query(default=100, ge=1, le=500),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    """Everyone who completed the daily of `theme` (default general) on this UTC date (default today), in finishing order,
    with their streak. Routes are never included; attempt_id opens the replay (GET /api/replays/{attempt_id},
    spoiler-guarded per theme by game_service)."""
    catalogs = get_catalogs()
    day = utc_date or utc_today()
    same_daily = (daily_completion.utc_date == day) & (daily_completion.theme == theme)
    total = session.scalar(select(func.count()).select_from(daily_completion).where(same_daily)) or 0
    rows = session.execute(select(daily_completion, profile).join(profile, profile.user_id == daily_completion.user_id)
                           .where(same_daily).order_by(daily_completion.finished_at, profile.nickname_key)
                           .limit(limit)).all()
    cards = summaries(session, [row[1] for row in rows])
    items = [{"position": index, "attempt_id": done.attempt_id, "theme": done.theme, "player": cards[owner.user_id], "status": done.status,
              "score": done.score, "hops": done.hops, "elapsed_ms": done.elapsed_ms, "finished_at": iso(done.finished_at),
              "current_daily_streak": cards[owner.user_id]["current_daily_streak"]}
             for index, (done, owner) in enumerate(rows, start=1)]
    return {"utc_date": day.isoformat(), "theme": theme, "theme_label": catalogs.theme_label(theme), "total": total, "items": items}
