"""Helpers shared by routers: lookups, pagination, activity rendering."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.catalogs import get_catalogs
from app.clock import utc_today
from app.domain.progression import find_profile
from app.models import activity, profile, race_result, user_stats
from app.views import iso, player_summary

max_page_size = 50


def profile_or_404(session: Session, nickname: str) -> profile:
    found = find_profile(session, nickname)
    if found is None:
        raise HTTPException(status_code=404, detail="player not found")
    return found


def summaries(session: Session, profiles: list[profile]) -> dict[str, dict]:
    ids = [row.user_id for row in profiles]
    stats = {row.user_id: row for row in session.scalars(select(user_stats).where(user_stats.user_id.in_(ids)))} if ids else {}
    return {row.user_id: player_summary(row, stats.get(row.user_id)) for row in profiles}


def activity_page(session: Session, user_ids: list[str] | None, limit: int, before: int | None) -> dict:
    query = select(activity).order_by(activity.activity_id.desc()).limit(limit + 1)
    if user_ids is not None:
        query = query.where(activity.user_id.in_(user_ids))
    if before is not None:
        query = query.where(activity.activity_id < before)
    rows = list(session.scalars(query))
    has_more = len(rows) > limit
    rows = rows[:limit]
    actors = summaries(session, list(session.scalars(select(profile).where(profile.user_id.in_({row.user_id for row in rows}))))) if rows else {}
    items = [{"activity_id": row.activity_id, "kind": row.kind, "created_at": iso(row.created_at), "actor": actors.get(row.user_id),
              "payload": row.payload or {}} for row in rows]
    return {"items": items, "next_before": rows[-1].activity_id if has_more and rows else None}


def result_view(row: race_result, *, hide_route: bool) -> dict:
    return {
        "attempt_id": row.attempt_id, "mode": row.mode, "theme": get_catalogs().theme_or_default(row.theme),
        "theme_label": get_catalogs().theme_label(row.theme), "status": row.status, "score": row.score, "hops": row.hops,
        "elapsed_ms": row.elapsed_ms, "hints_used": row.hints_used, "utc_date": row.utc_date.isoformat(),
        "start_title": row.start_title, "target_title": row.target_title,
        "route_titles": None if hide_route else list(row.route_titles or []), "route_hidden": hide_route,
        "finished_at": iso(row.finished_at), "xp_gained": row.xp_gained,
    }


def route_is_secret(row: race_result) -> bool:
    """Daily routes stay private until the race's UTC day is over."""
    return row.mode == "daily" and row.utc_date >= utc_today()
