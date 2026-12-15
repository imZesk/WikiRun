"""Profiles, XP/levels, achievements, missions and activity: the shared write path used by events and follows."""

from __future__ import annotations

from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.catalogs import achievement_def, get_catalogs
from app.config import get_settings
from app.domain.levels import level_for_xp
from app.domain.missions import active_missions
from app.models import activity, follow, profile, user_achievement, user_mission_progress, user_stats


def nickname_key(nickname: str) -> str:
    return nickname.strip().lower()


def find_profile(session: Session, nickname: str) -> profile | None:
    return session.scalar(select(profile).where(profile.nickname_key == nickname_key(nickname)))


def ensure_profile(
    session: Session,
    user_id: str,
    nickname: str | None,
    *,
    country_code: str | None = None,
    region_code: str | None = None,
    created_at: datetime | None = None,
    now: datetime,
    authoritative: bool = True,
) -> profile:
    """Create the profile (and its stats row) if missing; never overwrites user-edited fields.

    Only game_service events are authoritative about nicknames (game_db enforces uniqueness), so only
    they may take a nickname away from a stale profile. A nickname that merely arrives in a request
    header (authoritative=False) never evicts anyone: on a clash the new profile gets a placeholder
    until its user_registered or attempt_finished event brings the real one.
    """
    existing = session.get(profile, user_id)
    if existing is not None:
        if existing.country_code is None and country_code is not None:
            existing.country_code, existing.region_code = country_code, region_code
            existing.updated_at = now
        if created_at is not None and existing.created_at is not None and created_at < _aware(existing.created_at):
            # user_registered processed after an attempt_finished that created the profile: keep the real sign-up time
            existing.created_at = created_at
        if nickname and existing.nickname != nickname:
            holder = find_profile(session, nickname)
            if holder is None or (authoritative and holder.user_id != existing.user_id and _evict(session, holder)):
                existing.nickname, existing.nickname_key = nickname, nickname_key(nickname)
        return existing
    nick = (nickname or f"player_{user_id[:8]}").strip()
    clash = find_profile(session, nick)
    if clash is not None:
        if authoritative:
            _evict(session, clash)
        else:
            nick = f"_{user_id[:18]}"

    created = profile(
        user_id=user_id,
        nickname=nick,
        nickname_key=nickname_key(nick),
        accent_color="blue",
        country_code=country_code,
        region_code=region_code,
        showcase_medals=[],
        is_verified=nickname_key(nick) in get_settings().verified_set(),
        created_at=created_at or now,
        updated_at=now,
    )
    session.add(created)
    session.add(user_stats(user_id=user_id, updated_at=now))
    session.flush()
    return created


def _evict(session: Session, stale: profile) -> bool:
    """A stale profile kept a nickname game_service has since reassigned: park it on a placeholder."""
    stale.nickname = stale.nickname_key = f"_{stale.user_id[:18]}"
    session.flush()
    return True


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def lock_stats(session: Session, user_id: str) -> user_stats:
    stats = session.get(user_stats, user_id, with_for_update=True)
    if stats is None:
        stats = user_stats(user_id=user_id)
        session.add(stats)
        session.flush()
    for column in user_stats.__table__.columns:
        if getattr(stats, column.name) is None and column.default is not None and not column.nullable:
            setattr(stats, column.name, column.default.arg)
    return stats


def add_activity(session: Session, user_id: str, kind: str, payload: dict, at: datetime) -> None:
    session.add(activity(user_id=user_id, kind=kind, payload=payload, created_at=at))


class reward_log:
    """Collects what one action produced (returned to callers and stored on race_result.rewards)."""

    def __init__(self, stats: user_stats) -> None:
        self.level_before = stats.level or 1
        self.xp_gained = 0
        self.xp_breakdown: list[dict] = []
        self.achievements_unlocked: list[dict] = []
        self.missions_completed: list[dict] = []
        self.missions_progressed: list[dict] = []

    def as_dict(self, stats: user_stats) -> dict:
        return {
            "xp_gained": self.xp_gained,
            "xp_breakdown": self.xp_breakdown,
            "xp_total": stats.xp,
            "level_before": self.level_before,
            "level_after": stats.level,
            "leveled_up": stats.level > self.level_before,
            "achievements_unlocked": self.achievements_unlocked,
            "missions_completed": self.missions_completed,
            "missions_progressed": self.missions_progressed,
        }


def grant_xp(session: Session, stats: user_stats, amount: int, reason: str, at: datetime, log: reward_log | None) -> None:
    if amount <= 0:
        return
    before = stats.level or level_for_xp(stats.xp or 0)
    stats.xp = (stats.xp or 0) + amount
    stats.level = level_for_xp(stats.xp)
    stats.updated_at = at
    if log is not None:
        log.xp_gained += amount
        log.xp_breakdown.append({"reason": reason, "xp": amount})
    if stats.level > before:
        add_activity(session, stats.user_id, "level_up", {"level": stats.level, "xp": stats.xp}, at)


# ---- achievements

def social_counts(session: Session, user_id: str) -> tuple[int, int]:
    followers = session.scalar(select(func.count()).select_from(follow).where(follow.followee_id == user_id)) or 0
    following = session.scalar(select(func.count()).select_from(follow).where(follow.follower_id == user_id)) or 0
    return followers, following


def theme_progress(session: Session, user_id: str) -> dict[str, int]:
    """Themed-daily counters used by achievements: distinct themes ever completed, most themes completed on one UTC day."""
    from app.models import daily_completion

    distinct = session.scalar(select(func.count(func.distinct(daily_completion.theme))).where(daily_completion.user_id == user_id)) or 0
    per_day = select(func.count().label("themes")).where(daily_completion.user_id == user_id).group_by(daily_completion.utc_date).subquery()
    same_day = session.scalar(select(func.max(per_day.c.themes))) or 0
    return {"themes_completed": int(distinct), "themes_same_day": int(same_day)}


def metric_value(definition: achievement_def, stats: user_stats, owner: profile, social: tuple[int, int], flags: dict) -> int:
    kind, _, name = definition.metric.partition(":")
    if kind == "stat":
        if name == "wins":
            return (stats.daily_won or 0) + (stats.practice_won or 0)
        return int(getattr(stats, name) or 0)
    if kind == "social":
        return social[0] if name == "followers_count" else social[1]
    if kind == "profile":
        return int(bool(owner.avatar_file and owner.banner_file and (owner.bio or "").strip()))
    if kind == "event":
        return int(bool(flags.get(name)))
    if kind == "count":
        return int(flags.get(name) or 0)
    return 0


def unlocked_ids(session: Session, user_id: str) -> set[str]:
    return set(session.scalars(select(user_achievement.achievement_id).where(
        user_achievement.user_id == user_id, user_achievement.unlocked_at.is_not(None))))


def evaluate_achievements(
    session: Session, stats: user_stats, at: datetime, log: reward_log | None, flags: dict[str, bool] | None = None
) -> list[str]:
    catalogs = get_catalogs()
    owner = session.get(profile, stats.user_id)
    assert owner is not None
    already = unlocked_ids(session, stats.user_id)
    social = social_counts(session, stats.user_id)
    flags = dict(flags or {})
    if any(d.metric.startswith("count:") and d.id not in already for d in catalogs.achievements):
        flags.update(theme_progress(session, stats.user_id))
    unlocked: list[str] = []
    for definition in catalogs.achievements:
        if definition.id in already:
            continue
        if metric_value(definition, stats, owner, social, flags) < definition.target:
            continue
        session.add(user_achievement(user_id=stats.user_id, achievement_id=definition.id, unlocked_at=at, progress=definition.target))
        session.flush()
        unlocked.append(definition.id)
        add_activity(session, stats.user_id, "achievement_unlocked",
                     {"achievement_id": definition.id, "name": definition.name, "tier": definition.tier,
                      "icon_url": catalogs.icon_url(definition.icon)}, at)
        if log is not None:
            log.achievements_unlocked.append({"achievement_id": definition.id, "name": definition.name, "tier": definition.tier,
                                              "xp": definition.xp, "icon_url": catalogs.icon_url(definition.icon)})
        grant_xp(session, stats, definition.xp, f"achievement:{definition.id}", at, log)
    return unlocked


# ---- missions

def advance_missions(session: Session, user_id: str, signals: dict[str, int], day: date, at: datetime, log: reward_log | None) -> None:
    """Add increments (metric -> amount) to every mission active on `day` that tracks that metric."""
    for mission, period_key in active_missions(day):
        amount = signals.get(mission.metric, 0)
        if amount <= 0:
            continue
        row = session.get(user_mission_progress, (user_id, mission.id, period_key), with_for_update=True)
        if row is None:
            row = user_mission_progress(user_id=user_id, mission_id=mission.id, period_key=period_key, progress=0, target=mission.target)
            session.add(row)
        if row.completed_at is not None:
            continue
        row.progress = min(mission.target, (row.progress or 0) + amount)
        entry = {"mission_id": mission.id, "title": mission.title, "period": mission.period, "period_key": period_key,
                 "progress": row.progress, "target": mission.target, "xp": mission.xp}
        if row.progress >= mission.target:
            row.completed_at = at
            if log is not None:
                log.missions_completed.append(entry)
        elif log is not None:
            log.missions_progressed.append(entry)
    session.flush()


def settle_expired_missions(session: Session, user_id: str, today: date, at: datetime) -> int:
    """Credit missions completed but never claimed whose period is over (yesterday's dailies, last week's weekly).

    Claiming is only possible for the current period, so without this the XP of a mission completed late in the UTC
    day (or completed by yesterday's daily finished after midnight) would be lost at the reset. Returns the XP granted.
    The current period's missions are left alone: they still wait for the player's claim."""
    from app.clock import week_key

    current = {today.isoformat(), week_key(today)}
    rows = session.scalars(select(user_mission_progress).where(
        user_mission_progress.user_id == user_id,
        user_mission_progress.completed_at.is_not(None),
        user_mission_progress.claimed_at.is_(None),
    ).with_for_update()).all()
    expired = [row for row in rows if row.period_key not in current]
    if not expired:
        return 0
    catalogs = get_catalogs()
    stats = lock_stats(session, user_id)
    granted = 0
    for row in expired:
        row.claimed_at = at
        mission = catalogs.mission_by_id.get(row.mission_id)
        if mission is not None:
            grant_xp(session, stats, mission.xp, f"mission:{mission.id}", at, None)
            granted += mission.xp
    session.flush()
    return granted


def settle_all_expired_missions(session: Session, today: date, at: datetime) -> int:
    """Start-up sweep of settle_expired_missions for every player who has such missions."""
    from app.clock import week_key

    users = session.scalars(select(user_mission_progress.user_id).where(
        user_mission_progress.completed_at.is_not(None),
        user_mission_progress.claimed_at.is_(None),
        user_mission_progress.period_key.not_in([today.isoformat(), week_key(today)]),
    ).distinct()).all()
    return sum(settle_expired_missions(session, user_id, today, at) for user_id in users)


practice_recount_marker = "migration_practice_played_v1"


def recount_practice_played(session: Session) -> int | None:
    """One-time data fix: practice_played used to count abandoned practice races too. Recounted from race_result
    (every processed attempt is stored there) and only ever lowered; a processed_event marker makes it run once.
    Returns the number of corrected players, or None when it already ran."""
    from app.models import processed_event, race_result

    if session.get(processed_event, practice_recount_marker) is not None:
        return None
    finished = dict(session.execute(
        select(race_result.user_id, func.count())
        .where(race_result.mode == "practice", race_result.status != "abandoned")
        .group_by(race_result.user_id)
    ).all())
    changed = 0
    for stats in session.scalars(select(user_stats).with_for_update()).all():
        corrected = min(stats.practice_played or 0, int(finished.get(stats.user_id, 0)))
        if corrected != (stats.practice_played or 0):
            stats.practice_played = corrected
            changed += 1
    session.add(processed_event(event_id=practice_recount_marker, event_type="migration", outcome="processed",
                                processed_at=datetime.now(UTC)))
    session.flush()
    return changed
