"""Events, catalogs, geo lists, media and admin routes."""

from __future__ import annotations

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.catalogs import get_catalogs
from app.config import get_settings
from app.db import get_session
from app.deps import require_admin
from app.domain.event_processor import process_event
from app.domain.progression import find_profile
from app.models import processed_event, profile
from app.schemas import event_envelope, verified_patch
from app.uploads import safe_media_path
from app.views import media_url

logger = logging.getLogger("social_service.events")
max_card_ids = 100
system_router = APIRouter(prefix="/internal", tags=["system"])

media_headers = {
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-site",
}


@system_router.get("/health")
def health(session: Session = Depends(get_session, scope="function")) -> dict:
    session.execute(select(1))
    return {"status": "ok", "service": "social_service"}


@system_router.post("/events")
def receive_event(envelope: event_envelope, session: Session = Depends(get_session, scope="function")) -> dict:
    try:
        result = process_event(session, envelope)
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=f"invalid {envelope.event_type} payload: {error.errors()[0]['msg']}") from None
    logger.info("event_processed", extra={"event_id": envelope.event_id, "event_type": envelope.event_type, "outcome": result["status"]})
    return result


@system_router.get("/players/cards")
def player_cards(user_ids: str = Query(default=""), session: Session = Depends(get_session, scope="function")) -> dict:
    """Service-to-service (game_service arena cards; X-Internal-Token like every /internal route, not exposed by the
    gateway). Comma-separated user ids, at most 100; malformed ids and unknown users are skipped."""
    raw = [part.strip() for part in user_ids.split(",") if part.strip()]
    if len(raw) > max_card_ids:
        raise HTTPException(status_code=422, detail=f"user_ids accepts at most {max_card_ids} ids")
    ids: list[str] = []
    for part in raw:
        try:
            ids.append(str(uuid.UUID(part)))
        except ValueError:
            continue
    rows = list(session.scalars(select(profile).where(profile.user_id.in_(set(ids))))) if ids else []
    by_id = {row.user_id: row for row in rows}
    return {"items": [
        {"user_id": row.user_id, "nickname": row.nickname, "display_name": row.display_name or row.nickname,
         "avatar_url": media_url(row.avatar_file), "accent_color": row.accent_color, "country_code": row.country_code}
        for row in (by_id[user_id] for user_id in dict.fromkeys(ids) if user_id in by_id)]}


@system_router.get("/achievements")
def achievements_catalog() -> dict:
    catalogs = get_catalogs()
    return {"tiers": catalogs.tier_xp, "items": [
        {"achievement_id": row.id, "name": row.name, "description": row.description, "tier": row.tier, "xp": row.xp,
         "icon_url": catalogs.icon_url(row.icon), "medal_id": f"achievement_{row.id}", "target": row.target}
        for row in catalogs.achievements]}


@system_router.get("/medals/catalog")
def medals_catalog() -> dict:
    catalogs = get_catalogs()
    static = [{"medal_id": row["medal_id"], "kind": row["kind"], "label": row["label"], "icon_url": catalogs.icon_url(row["icon"]),
               **({"threshold": row["threshold"]} if "threshold" in row else {})} for row in catalogs.static_medals]
    achievements = [{"medal_id": f"achievement_{row.id}", "kind": "achievement", "label": row.name, "tier": row.tier,
                     "icon_url": catalogs.icon_url(row.icon)} for row in catalogs.achievements]
    return {
        "medals": static + achievements,
        "derived": {
            "country": {"medal_id": "country_{code}", "icon_url": catalogs.country_flag_url},
            "region": {"medal_id": "region_{code}", "icon_url": catalogs.region_flag_url},
        },
        "icon_files": [catalogs.icon_url(name) for name in catalogs.icon_files],
        "accent_palette": [{"name": name, "hex": value} for name, value in catalogs.accent_palette.items()],
    }


@system_router.get("/geo/countries")
def geo_countries() -> dict:
    catalogs = get_catalogs()
    return {"items": [{"code": row["code"], "name_en": row["name_en"], "name_es": row["name_es"],
                       "flag_url": catalogs.country_flag_url.format(code=row["code"].lower()),
                       "has_regions": row["code"] == "ES"} for row in catalogs.countries]}


@system_router.get("/geo/regions")
def geo_regions(country_code: str = Query(min_length=2, max_length=2)) -> dict:
    catalogs = get_catalogs()
    code = country_code.upper()
    if code not in catalogs.country_by_code:
        raise HTTPException(status_code=422, detail="country_code must be an ISO 3166-1 alpha-2 code")
    items = [catalogs.region_view(row["code"]) for row in catalogs.regions] if code == "ES" else []
    return {"country_code": code, "required": code == "ES", "items": items}


@system_router.get("/media/{file_name}")
def get_media(file_name: str) -> FileResponse:
    path = safe_media_path(get_settings().media_dir, file_name)
    if path is None or not path.is_file():
        raise HTTPException(status_code=404, detail="media not found")
    return FileResponse(path, media_type="image/webp", headers=media_headers)


# ---- admin (X-Admin-Token)

@system_router.put("/admin/profiles/{nickname}/verified", dependencies=[Depends(require_admin)])
def set_verified(nickname: str, body: verified_patch, session: Session = Depends(get_session, scope="function")) -> dict:
    owner = find_profile(session, nickname)
    if owner is None:
        raise HTTPException(status_code=404, detail="player not found")
    owner.is_verified = body.is_verified
    return {"nickname": owner.nickname, "is_verified": owner.is_verified}


@system_router.get("/admin/status", dependencies=[Depends(require_admin)])
def admin_status(session: Session = Depends(get_session, scope="function")) -> dict:
    return {
        "profiles": session.scalar(select(func.count()).select_from(profile)) or 0,
        "processed_events": session.scalar(select(func.count()).select_from(processed_event)) or 0,
    }
