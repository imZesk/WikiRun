"""Public profile reads: /internal/profiles/{nickname}[/...]"""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.clock import utc_today
from app.db import get_session
from app.deps import optional_user_id
from app.models import daily_completion, follow, profile, race_result, user_stats
from app.routers.common import activity_page, max_page_size, profile_or_404, result_view, route_is_secret, summaries
from app.views import achievements_view, heatmap_view, iso, profile_view

profiles_router = APIRouter(prefix="/internal/profiles", tags=["profiles"])


@profiles_router.get("/{nickname}")
def get_profile(nickname: str, viewer_id: str | None = Depends(optional_user_id), session: Session = Depends(get_session, scope="function")) -> dict:
    return profile_view(session, profile_or_404(session, nickname), viewer_id)


@profiles_router.get("/{nickname}/achievements")
def get_achievements(nickname: str, session: Session = Depends(get_session, scope="function")) -> dict:
    owner = profile_or_404(session, nickname)
    items = achievements_view(session, owner, session.get(user_stats, owner.user_id))
    return {"nickname": owner.nickname, "unlocked_count": sum(1 for item in items if item["unlocked"]), "total": len(items), "items": items}


@profiles_router.get("/{nickname}/activity")
def get_activity(
    nickname: str,
    limit: int = Query(default=20, ge=1, le=max_page_size),
    before: int | None = Query(default=None, ge=1),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    owner = profile_or_404(session, nickname)
    return activity_page(session, [owner.user_id], limit, before)


@profiles_router.get("/{nickname}/heatmap")
def get_heatmap(nickname: str, session: Session = Depends(get_session, scope="function")) -> dict:
    owner = profile_or_404(session, nickname)
    today = utc_today()
    rows = session.execute(select(daily_completion.utc_date, daily_completion.status, daily_completion.score).where(
        daily_completion.user_id == owner.user_id, daily_completion.utc_date >= today - timedelta(days=364))
        .order_by(daily_completion.utc_date, daily_completion.score)).all()
    # several themed dailies on one day: the day shows its best result (a win beats a timeout, then the best score)
    best: dict = {}
    themes_per_day: dict = {}
    for day, status, score in rows:
        themes_per_day[day] = themes_per_day.get(day, 0) + 1
        current = best.get(day)
        if current is None or (status == "won", score) >= (current[0] == "won", current[1]):
            best[day] = (status, score)
    return {"nickname": owner.nickname, **heatmap_view(best, session.get(user_stats, owner.user_id), today, themes_per_day)}


def _follow_list(session: Session, owner: profile, *, followers: bool, page: int, page_size: int) -> dict:
    other = follow.follower_id if followers else follow.followee_id
    mine = follow.followee_id if followers else follow.follower_id
    total = session.scalar(select(func.count()).select_from(follow).where(mine == owner.user_id)) or 0
    rows = session.execute(select(profile, follow.created_at).join(follow, other == profile.user_id).where(mine == owner.user_id)
                           .order_by(follow.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    cards = summaries(session, [row[0] for row in rows])
    return {"nickname": owner.nickname, "total": total, "page": page, "page_size": page_size,
            "items": [{**cards[row[0].user_id], "followed_at": iso(row[1])} for row in rows]}


@profiles_router.get("/{nickname}/followers")
def get_followers(nickname: str, page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=max_page_size),
                  session: Session = Depends(get_session, scope="function")) -> dict:
    return _follow_list(session, profile_or_404(session, nickname), followers=True, page=page, page_size=page_size)


@profiles_router.get("/{nickname}/following")
def get_following(nickname: str, page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=max_page_size),
                  session: Session = Depends(get_session, scope="function")) -> dict:
    return _follow_list(session, profile_or_404(session, nickname), followers=False, page=page, page_size=page_size)


@profiles_router.get("/{nickname}/attempts")
def get_attempts(
    nickname: str,
    limit: int = Query(default=20, ge=1, le=max_page_size),
    mode: str | None = Query(default=None, pattern="^(daily|practice)$"),
    session: Session = Depends(get_session, scope="function"),
) -> dict:
    owner = profile_or_404(session, nickname)
    query = select(race_result).where(race_result.user_id == owner.user_id).order_by(race_result.finished_at.desc()).limit(limit)
    if mode:
        query = query.where(race_result.mode == mode)
    # today's daily route is hidden from everyone, owner included (the owner's own result page reads game_service)
    return {"nickname": owner.nickname, "items": [result_view(row, hide_route=route_is_secret(row)) for row in session.scalars(query)]}
