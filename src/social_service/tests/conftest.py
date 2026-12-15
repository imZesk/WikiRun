"""Shared fixtures: in-memory SQLite, temp media dir, frozen UTC clock, helpers to post events."""

from __future__ import annotations

import os
import tempfile
import uuid
from datetime import UTC, date, datetime, timedelta

os.environ["LOG_LEVEL"] = "WARNING"
os.environ["MEDIA_DIR"] = tempfile.mkdtemp(prefix="social_media_")
os.environ["VERIFIED_NICKNAMES"] = "marco"
os.environ["INTERNAL_API_TOKEN"] = ""
os.environ["SOCIAL_ADMIN_TOKEN"] = "admin_secret"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import clock  # noqa: E402
from app.config import get_settings  # noqa: E402

get_settings.cache_clear()


@pytest.fixture
def client():
    from app.main import create_app

    # SOCIAL_TEST_DB_URL=postgresql://... runs the same suite against a real (throwaway!) PostgreSQL database
    database_url = os.environ.get("SOCIAL_TEST_DB_URL") or "sqlite://"
    if database_url != "sqlite://":
        from app.db import build_engine
        from app.models import base_model

        engine = build_engine(database_url)
        base_model.metadata.drop_all(engine)
        engine.dispose()
    app = create_app(database_url=database_url)
    clock.set_now(datetime(2026, 12, 2, 12, 0, tzinfo=UTC))
    with TestClient(app) as test_client:
        yield test_client
    clock.set_now(None)


def set_day(day: date, hour: int = 12) -> datetime:
    moment = datetime(day.year, day.month, day.day, hour, tzinfo=UTC)
    clock.set_now(moment)
    return moment


class players:
    """Helper around one TestClient: register users and send attempt events."""

    def __init__(self, client: TestClient) -> None:
        self.client = client
        self.ids: dict[str, str] = {}

    def register(self, nickname: str, country_code: str | None = "FR", region_code: str | None = None) -> str:
        user_id = str(uuid.uuid4())
        self.ids[nickname] = user_id
        response = self.send("user_registered", {"user_id": user_id, "nickname": nickname, "country_code": country_code,
                                                 "region_code": region_code, "registered_at": clock.utc_now().isoformat()})
        assert response.status_code == 200, response.text
        return user_id

    def send(self, event_type: str, payload: dict, event_id: str | None = None):
        return self.client.post("/internal/events", json={"event_id": event_id or str(uuid.uuid4()), "event_type": event_type,
                                                          "occurred_at": clock.utc_now().isoformat(), "payload": payload})

    def finish(self, nickname: str, *, mode: str = "daily", status: str = "won", score: int = 800, hops: int = 4,
               elapsed_ms: int = 120_000, hints_used: int = 0, utc_date: date | None = None, target_title: str = "Rembrandt",
               route_titles: list[str] | None = None, finished_at: datetime | None = None, event_id: str | None = None,
               attempt_id: str | None = None, shortest_hops: int | None = None, theme: str | None = None):
        finished = finished_at or clock.utc_now()
        payload = {"attempt_id": attempt_id or str(uuid.uuid4()), "user_id": self.ids[nickname], "nickname": nickname, "mode": mode,
                   "status": status, "score": score, "hops": hops, "elapsed_ms": elapsed_ms, "hints_used": hints_used,
                   "utc_date": (utc_date or finished.date()).isoformat(), "start_title": "Pac-Man", "target_title": target_title,
                   "route_titles": route_titles or ["Pac-Man", "Germany", "Netherlands", target_title],
                   "finished_at": finished.isoformat()}
        if shortest_hops is not None:
            payload["shortest_hops"] = shortest_hops
        if theme is not None:
            payload["theme"] = theme
        response = self.send("attempt_finished", payload, event_id)
        assert response.status_code == 200, response.text
        return response.json()

    def headers(self, nickname: str) -> dict:
        return {"X-User-Id": self.ids[nickname], "X-User-Nickname": nickname}


@pytest.fixture
def game(client) -> players:
    return players(client)


def days_back(start: date, count: int) -> list[date]:
    return [start - timedelta(days=offset) for offset in range(count)][::-1]


def make_image(width: int, height: int, fmt: str = "PNG", **save_kwargs) -> bytes:
    import io

    from PIL import Image

    image = Image.new("RGB", (width, height), (200, 30, 30))
    for x in range(0, width, 7):
        image.putpixel((x, height // 2), (10, 200, 10))
    out = io.BytesIO()
    image.save(out, format=fmt, **save_kwargs)
    return out.getvalue()


@pytest.fixture
def png_bytes():
    return lambda width=64, height=64: make_image(width, height)
