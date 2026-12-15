"""Response builders (snake_case JSON). Relative URLs: /media/... (gateway), /flags/... and /medals/... (web_client)."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.catalogs import get_catalogs
from app.clock import utc_today
from app.domain.levels import level_progress
from app.domain.progression import social_counts, unlocked_ids
from app.domain.streaks import effective_current_streak, streak_at_risk
from app.models import follow, profile, user_achievement, user_stats

tier_order = {"gold": 0, "silver": 1, "bronze": 2}


def media_url(file_name: str | None) -> str | None:
    return f"/media/{file_name}" if file_name else None


def iso(value: datetime | date | None) -> str | None:
    return value.isoformat() if value is not None else None


def current_streak(stats: user_stats | None, today: date | None = None) -> int:
    if stats is None:
        return 0
    return effective_current_streak(stats.current_daily_streak or 0, stats.last_daily_date, today or utc_today())


def player_summary(owner: profile, stats: user_stats | None) -> dict:
    catalogs = get_catalogs()
    return {
        "user_id": owner.user_id,
        "nickname": owner.nickname,
        "display_name": owner.display_name or owner.nickname,
        "avatar_url": media_url(owner.avatar_file),
        "accent_color": owner.accent_color,
        "country": catalogs.country_view(owner.country_code),
        "region": catalogs.region_view(owner.region_code),
        "is_verified": owner.is_verified,
        "level": stats.level if stats else 1,
        "xp": stats.xp if stats else 0,
        "current_daily_streak": current_streak(stats),
    }


def stats_view(stats: user_stats | None) -> dict:
    if stats is None:
        stats = user_stats(user_id="")
    today = utc_today()
    wins = (stats.daily_won or 0) + (stats.practice_won or 0)
    races = stats.races_total or 0
    return {
        "races_total": races,
        "daily_played": stats.daily_played or 0,
        "daily_completed": stats.daily_completed or 0,
        "daily_won": stats.daily_won or 0,
        "practice_played": stats.practice_played or 0,
        "practice_won": stats.practice_won or 0,
        "wins_total": wins,
        "win_rate": round(wins / races, 4) if races else 0.0,
        "best_score": stats.best_score or 0,
        "fastest_win_ms": stats.fastest_win_ms,
        "fewest_hops_win": stats.fewest_hops_win,
        "avg_hops_won": round((stats.hops_won_total or 0) / wins, 2) if wins else None,
        "total_clicks": stats.total_clicks or 0,
        "total_time_ms": stats.total_time_ms or 0,
        "hints_used_total": stats.hints_used_total or 0,
        "current_daily_streak": current_streak(stats, today),
        "longest_daily_streak": stats.longest_daily_streak or 0,
        "last_daily_date": iso(stats.last_daily_date),
        "streak_at_risk": streak_at_risk(stats.last_daily_date, today) and (stats.current_daily_streak or 0) > 0,
        **level_progress(stats.xp or 0),
    }


def user_medals(session: Session, owner: profile, stats: user_stats | None) -> list[dict]:
    """Every medal this user has earned, in display order."""
    catalogs = get_catalogs()
    medals: list[dict] = []
    country = catalogs.country_view(owner.country_code)
    if country:
        medals.append({"medal_id": f"country_{country['code'].lower()}", "kind": "country", "label": country["name"],
                       "icon_url": country["flag_url"]})
    region = catalogs.region_view(owner.region_code)
    if region:
        medals.append({"medal_id": f"region_{region['code'].lower()}", "kind": "region", "label": region["name"],
                       "icon_url": region["flag_url"]})
    if owner.is_verified:
        medals.append({"medal_id": "verified", "kind": "verified", "label": "Verified", "icon_url": catalogs.icon_url("verified")})
    level = stats.level if stats else 1
    medals.append({"medal_id": "level", "kind": "level", "label": f"Level {level}", "icon_url": catalogs.icon_url(level_icon(level)),
                   "value": level})
    longest = stats.longest_daily_streak if stats else 0
    flames = [row for row in catalogs.static_medals if row["kind"] == "streak" and (longest or 0) >= row["threshold"]]
    if flames:
        best = max(flames, key=lambda row: row["threshold"])
        medals.append({"medal_id": best["medal_id"], "kind": "streak", "label": best["label"], "icon_url": catalogs.icon_url(best["icon"]),
                       "value": best["threshold"]})
    rows = session.execute(select(user_achievement.achievement_id, user_achievement.unlocked_at).where(
        user_achievement.user_id == owner.user_id, user_achievement.unlocked_at.is_not(None))).all()
    achieved = []
    for achievement_id, unlocked_at in rows:
        definition = catalogs.achievement_by_id.get(achievement_id)
        if definition is None:
            continue
        achieved.append((tier_order.get(definition.tier, 3), unlocked_at, definition))
    achieved.sort(key=lambda row: (row[0], row[1]))
    for _, _, definition in achieved:
        medals.append({"medal_id": f"achievement_{definition.id}", "kind": "achievement", "label": definition.name,
                       "icon_url": catalogs.icon_url(definition.icon), "tier": definition.tier})
    return medals


def level_icon(level: int) -> str:
    """Level shield tier, matching web_client/public/medals/level_*.svg."""
    if level >= 20:
        return "level_master"
    if level >= 10:
        return "level_expert"
    if level >= 5:
        return "level_adept"
    return "level_novice"


def achievements_view(session: Session, owner: profile, stats: user_stats | None) -> list[dict]:
    from app.domain.progression import metric_value, theme_progress

    catalogs = get_catalogs()
    unlocked = {row.achievement_id: row for row in session.scalars(
        select(user_achievement).where(user_achievement.user_id == owner.user_id))}
    social = social_counts(session, owner.user_id)
    stats = stats or user_stats(user_id=owner.user_id)
    counters = theme_progress(session, owner.user_id)
    items = []
    for definition in catalogs.achievements:
        row = unlocked.get(definition.id)
        done = row is not None and row.unlocked_at is not None
        progress = definition.target if done else min(definition.target, metric_value(definition, stats, owner, social, counters))
        items.append({
            "achievement_id": definition.id, "name": definition.name, "description": definition.description,
            "tier": definition.tier, "xp": definition.xp, "icon_url": catalogs.icon_url(definition.icon),
            "medal_id": f"achievement_{definition.id}", "unlocked": done, "unlocked_at": iso(row.unlocked_at) if done else None,
            "progress": progress, "target": definition.target,
        })
    return items


def profile_view(session: Session, owner: profile, viewer_id: str | None) -> dict:
    catalogs = get_catalogs()
    stats = session.get(user_stats, owner.user_id)
    followers, following = social_counts(session, owner.user_id)
    medals = user_medals(session, owner, stats)
    by_id = {medal["medal_id"]: medal for medal in medals}
    is_following = follows_back = False
    if viewer_id and viewer_id != owner.user_id:
        is_following = session.get(follow, (viewer_id, owner.user_id)) is not None
        follows_back = session.get(follow, (owner.user_id, viewer_id)) is not None
    progress = level_progress(stats.xp if stats else 0)
    return {
        "user_id": owner.user_id,
        "nickname": owner.nickname,
        "display_name": owner.display_name or owner.nickname,
        "bio": owner.bio,
        "avatar_url": media_url(owner.avatar_file),
        "banner_url": media_url(owner.banner_file),
        "accent_color": owner.accent_color,
        "accent_hex": catalogs.accent_palette.get(owner.accent_color),
        "country": catalogs.country_view(owner.country_code),
        "region": catalogs.region_view(owner.region_code),
        "favorite_article": owner.favorite_article,
        "is_verified": owner.is_verified,
        "created_at": iso(owner.created_at),
        "level": progress["level"],
        "xp": progress["xp"],
        "xp_into_level": progress["xp_into_level"],
        "xp_for_next_level": progress["xp_for_next_level"],
        "stats": stats_view(stats),
        "medals": medals,
        "showcase_medals": [by_id[medal_id] for medal_id in (owner.showcase_medals or []) if medal_id in by_id],
        "achievements_unlocked_count": len(unlocked_ids(session, owner.user_id)),
        "achievements_total": len(catalogs.achievements),
        "followers_count": followers,
        "following_count": following,
        "is_self": viewer_id == owner.user_id,
        "is_following": is_following,
        "follows_you": follows_back,
        "is_friend": is_following and follows_back,
    }


def heatmap_view(dates_status: dict[date, tuple[str, int]], stats: user_stats | None, today: date,
                 themes_per_day: dict[date, int] | None = None) -> dict:
    start = today - timedelta(days=364)
    days = []
    for offset in range(365):
        day = start + timedelta(days=offset)
        entry = dates_status.get(day)
        days.append({"date": day.isoformat(), "count": 1 if entry else 0, "value": 0 if not entry else (2 if entry[0] == "won" else 1),
                     "status": entry[0] if entry else None, "score": entry[1] if entry else None,
                     "themes_completed": (themes_per_day or {}).get(day, 1 if entry else 0)})
    completed = sorted(day.isoformat() for day in dates_status if start <= day <= today)
    return {
        "start_date": start.isoformat(),
        "end_date": today.isoformat(),
        "total_completed": len(completed),
        "daily_dates": completed,
        "current_daily_streak": current_streak(stats, today),
        "longest_daily_streak": stats.longest_daily_streak if stats else 0,
        "days": days,
    }
