"""Request dependencies: caller identity (set by the gateway after JWT verification) and shared-secret checks."""

from __future__ import annotations

import hmac
import uuid

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.clock import utc_now
from app.config import get_settings
from app.db import get_session
from app.domain.progression import ensure_profile
from app.models import profile

user_id_header = "X-User-Id"
nickname_header = "X-User-Nickname"
internal_token_header = "X-Internal-Token"
admin_token_header = "X-Admin-Token"


def _parse_user_id(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        return str(uuid.UUID(raw.strip()))
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{user_id_header} must be a uuid") from None


def optional_user_id(x_user_id: str | None = Header(default=None, alias=user_id_header)) -> str | None:
    return _parse_user_id(x_user_id)


def required_user_id(x_user_id: str | None = Header(default=None, alias=user_id_header)) -> str:
    parsed = _parse_user_id(x_user_id)
    if parsed is None:
        raise HTTPException(status_code=401, detail="authentication required")
    return parsed


def current_profile(
    user_id: str = Depends(required_user_id),
    x_user_nickname: str | None = Header(default=None, alias=nickname_header),
    session: Session = Depends(get_session, scope="function"),
) -> profile:
    """The caller's profile; created lazily if the user_registered event has not been processed yet."""
    return load_profile(session, user_id, x_user_nickname)


def load_profile(session: Session, user_id: str, raw_nickname: str | None) -> profile:
    existing = session.get(profile, user_id)
    if existing is not None:
        return existing
    nickname = (raw_nickname or "").strip()[:20] or None
    return ensure_profile(session, user_id, nickname, now=utc_now(), authoritative=False)


def check_internal_token(token: str | None) -> bool:
    expected = get_settings().internal_api_token
    if not expected:
        return True
    return token is not None and hmac.compare_digest(token.encode(), expected.encode())


def require_admin(x_admin_token: str | None = Header(default=None, alias=admin_token_header)) -> None:
    expected = get_settings().social_admin_token
    if not expected:
        raise HTTPException(status_code=403, detail="admin routes are disabled (SOCIAL_ADMIN_TOKEN is empty)")
    if x_admin_token is None or not hmac.compare_digest(x_admin_token.encode(), expected.encode()):
        raise HTTPException(status_code=403, detail="admin token required")
