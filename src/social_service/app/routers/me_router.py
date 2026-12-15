"""The caller's own profile, uploads, missions and rewards: /internal/me/..."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.catalogs import get_catalogs, validate_location
from app.clock import next_midnight, next_week_start, utc_now, utc_today, week_key
from app.config import get_settings
from app.db import get_session, session_scope
from app.deps import current_profile, load_profile, nickname_header, required_user_id
from app.domain.missions import active_missions
from app.domain.progression import evaluate_achievements, grant_xp, lock_stats, reward_log, settle_expired_missions
from app.models import profile, race_result, user_mission_progress, user_stats
from app.schemas import profile_patch
from app.uploads import delete_media, process_image, store_media, upload_error
from app.views import iso, profile_view, user_medals

me_router = APIRouter(prefix="/internal/me", tags=["me"])

control_chars = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _clean_text(value: str | None, *, single_line: bool) -> str | None:
    if value is None:
        return None
    value = control_chars.sub("", value)
    if single_line:
        value = " ".join(value.split())
    value = value.strip()
    return value or None


def _me_view(session: Session, owner: profile) -> dict:
    view = profile_view(session, owner, owner.user_id)
    view["region_code"] = owner.region_code
    view["country_code"] = owner.country_code
    view["showcase_medal_ids"] = list(owner.showcase_medals or [])
    view["accent_palette"] = [{"name": name, "hex": value} for name, value in get_catalogs().accent_palette.items()]
    return view


@me_router.get("/profile")
def get_my_profile(owner: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    settle_expired_missions(session, owner.user_id, utc_today(), utc_now())
    return _me_view(session, owner)


@me_router.patch("/profile")
def patch_my_profile(body: profile_patch, owner: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    catalogs = get_catalogs()
    sent = body.model_fields_set
    if "display_name" in sent:
        owner.display_name = _clean_text(body.display_name, single_line=True)
    if "bio" in sent:
        owner.bio = _clean_text(body.bio, single_line=False)
    if "favorite_article" in sent:
        owner.favorite_article = _clean_text(body.favorite_article, single_line=True)
    if "accent_color" in sent:
        if body.accent_color not in catalogs.accent_palette:
            raise HTTPException(status_code=422, detail=f"accent_color must be one of: {', '.join(catalogs.accent_palette)}")
        owner.accent_color = body.accent_color
    if "country_code" in sent or "region_code" in sent:
        country = body.country_code if "country_code" in sent else owner.country_code
        if "region_code" in sent:
            region = body.region_code
        else:
            same_country = (country or "").upper() == (owner.country_code or "")
            region = owner.region_code if same_country else None
        try:
            owner.country_code, owner.region_code = validate_location(country, region, country_required=True)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
    stats = session.get(user_stats, owner.user_id)
    if "showcase_medals" in sent:
        wanted = body.showcase_medals or []
        if len(set(wanted)) != len(wanted):
            raise HTTPException(status_code=422, detail="showcase_medals must not repeat")
        owned = {medal["medal_id"] for medal in user_medals(session, owner, stats)}
        missing = [medal_id for medal_id in wanted if medal_id not in owned]
        if missing:
            raise HTTPException(status_code=422, detail=f"medals not earned: {', '.join(missing[:6])}")
        owner.showcase_medals = list(wanted)
    owner.updated_at = utc_now()
    session.flush()
    _check_customiser(session, owner)
    return _me_view(session, owner)


def _check_customiser(session: Session, owner: profile) -> None:
    stats = lock_stats(session, owner.user_id)
    evaluate_achievements(session, stats, utc_now(), None)


def _set_media(kind: str, user_id: str, raw_nickname: str | None, name: str | None) -> str | None:
    """Point the profile's avatar/banner at `name` in its own transaction; returns the previous file name once the
    change is committed (blocking DB work: always called from a worker thread)."""
    column = "avatar_file" if kind == "avatar" else "banner_file"
    with session_scope() as session:
        owner = load_profile(session, user_id, raw_nickname)
        previous = getattr(owner, column)
        setattr(owner, column, name)
        owner.updated_at = utc_now()
        session.flush()
        if name is not None:
            _check_customiser(session, owner)
    return previous


async def _upload(kind: str, file: UploadFile, request: Request, user_id: str, raw_nickname: str | None) -> dict:
    settings = get_settings()
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > settings.max_upload_bytes + 64 * 1024:
        raise HTTPException(status_code=413, detail=f"file is larger than {settings.max_upload_bytes // (1024 * 1024)} MB")
    data = await file.read(settings.max_upload_bytes + 1)
    try:
        encoded = await run_in_threadpool(process_image, data, kind, settings.max_upload_bytes, settings.max_image_pixels)
    except upload_error as error:
        raise HTTPException(status_code=error.status_code, detail=error.message) from None
    name = await run_in_threadpool(store_media, settings.media_dir, kind, encoded)
    try:
        previous = await run_in_threadpool(_set_media, kind, user_id, raw_nickname, name)
    except BaseException:
        await run_in_threadpool(delete_media, settings.media_dir, name)  # nothing references the new file
        raise
    # the old file goes only after the commit: a failed transaction keeps the profile pointing at an existing file
    await run_in_threadpool(delete_media, settings.media_dir, previous)
    return {f"{kind}_url": f"/media/{name}", "file": name, "content_type": "image/webp", "bytes": len(encoded)}


@me_router.post("/avatar")
async def upload_avatar(request: Request, file: UploadFile = File(...), user_id: str = Depends(required_user_id),
                        x_user_nickname: str | None = Header(default=None, alias=nickname_header)) -> dict:
    return await _upload("avatar", file, request, user_id, x_user_nickname)


@me_router.post("/banner")
async def upload_banner(request: Request, file: UploadFile = File(...), user_id: str = Depends(required_user_id),
                        x_user_nickname: str | None = Header(default=None, alias=nickname_header)) -> dict:
    return await _upload("banner", file, request, user_id, x_user_nickname)


def _delete(kind: str, user_id: str, raw_nickname: str | None) -> dict:
    previous = _set_media(kind, user_id, raw_nickname, None)
    delete_media(get_settings().media_dir, previous)  # after the commit
    return {"deleted": previous is not None}


# sync handlers: FastAPI runs them in its threadpool, so the blocking DB work stays off the event loop
@me_router.delete("/avatar")
def delete_avatar(user_id: str = Depends(required_user_id),
                  x_user_nickname: str | None = Header(default=None, alias=nickname_header)) -> dict:
    return _delete("avatar", user_id, x_user_nickname)


@me_router.delete("/banner")
def delete_banner(user_id: str = Depends(required_user_id),
                  x_user_nickname: str | None = Header(default=None, alias=nickname_header)) -> dict:
    return _delete("banner", user_id, x_user_nickname)


def _mission_view(mission, period_key: str, row: user_mission_progress | None) -> dict:  # noqa: ANN001
    return {
        "mission_id": mission.id, "title": mission.title, "description": mission.description, "period": mission.period,
        "period_key": period_key, "progress": row.progress if row else 0, "target": mission.target, "xp": mission.xp,
        "completed": bool(row and row.completed_at), "completed_at": iso(row.completed_at) if row else None,
        "claimed": bool(row and row.claimed_at), "claimed_at": iso(row.claimed_at) if row else None,
    }


@me_router.get("/missions")
def get_missions(owner: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    today = utc_today()
    settle_expired_missions(session, owner.user_id, today, utc_now())
    active = active_missions(today)
    rows = {(row.mission_id, row.period_key): row for row in session.scalars(select(user_mission_progress).where(
        user_mission_progress.user_id == owner.user_id,
        user_mission_progress.period_key.in_({today.isoformat(), week_key(today)})))}
    views = [_mission_view(mission, key, rows.get((mission.id, key))) for mission, key in active]
    return {
        "utc_date": today.isoformat(), "week_key": week_key(today),
        "daily": [view for view in views if view["period"] == "daily"],
        "weekly": [view for view in views if view["period"] == "weekly"],
        "daily_resets_at": iso(next_midnight(today)), "weekly_resets_at": iso(next_week_start(today)),
    }


@me_router.post("/missions/{mission_id}/claim")
def claim_mission(mission_id: str, owner: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    today = utc_today()
    settle_expired_missions(session, owner.user_id, today, utc_now())
    match = next(((mission, key) for mission, key in active_missions(today) if mission.id == mission_id), None)
    if match is None:
        raise HTTPException(status_code=404, detail="mission is not active today")
    mission, period_key = match
    row = session.get(user_mission_progress, (owner.user_id, mission.id, period_key), with_for_update=True)
    if row is None or row.completed_at is None:
        raise HTTPException(status_code=409, detail="mission is not completed yet")
    if row.claimed_at is not None:
        raise HTTPException(status_code=409, detail="mission reward already claimed")
    now = utc_now()
    row.claimed_at = now
    stats = lock_stats(session, owner.user_id)
    log = reward_log(stats)
    grant_xp(session, stats, mission.xp, f"mission:{mission.id}", now, log)
    session.flush()
    return {"mission": _mission_view(mission, period_key, row), **log.as_dict(stats)}


@me_router.get("/rewards/{attempt_id}")
def get_rewards(attempt_id: str, owner: profile = Depends(current_profile), session: Session = Depends(get_session, scope="function")) -> dict:
    """What a finished attempt produced (XP, achievements, missions). 404 until the attempt_finished event is processed:
    the result page polls this for a few seconds."""
    row = session.get(race_result, attempt_id)
    if row is None or row.user_id != owner.user_id:
        raise HTTPException(status_code=404, detail="rewards not available yet")
    return {"attempt_id": row.attempt_id, "mode": row.mode, "status": row.status, **(row.rewards or {})}
