from datetime import date, timedelta

from app.catalogs import get_catalogs
from app.domain.missions import active_missions, daily_missions_for, weekly_missions_for
from tests.conftest import players, set_day


def test_missions_are_deterministic_per_date():
    day = date(2026, 12, 2)
    assert [m.id for m in daily_missions_for(day)] == [m.id for m in daily_missions_for(day)]
    assert len(daily_missions_for(day)) == 3 and len({m.id for m in daily_missions_for(day)}) == 3
    assert len(weekly_missions_for(day)) == 1
    # same ISO week -> same weekly mission
    monday = day - timedelta(days=day.weekday())
    assert all(weekly_missions_for(monday + timedelta(days=i))[0].id == weekly_missions_for(monday)[0].id for i in range(7))
    selections = {tuple(m.id for m in daily_missions_for(day + timedelta(days=i))) for i in range(30)}
    assert len(selections) > 5


def find_day_with(mission_id: str, start: date) -> date:
    for offset in range(400):
        day = start + timedelta(days=offset)
        if any(m.id == mission_id for m, _ in active_missions(day)):
            return day
    raise AssertionError(mission_id)


def missions(client, game, nickname):
    body = client.get("/internal/me/missions", headers=game.headers(nickname)).json()
    return {m["mission_id"]: m for m in body["daily"] + body["weekly"]}, body


def test_missions_endpoint_shape(client, game: players):
    game.register("ada")
    by_id, body = missions(client, game, "ada")
    assert body["utc_date"] == "2026-12-02" and body["week_key"] == "2026-W49"
    assert len(body["daily"]) == 3 and len(body["weekly"]) == 1
    assert body["daily_resets_at"].startswith("2026-12-03T00:00:00")
    assert all(m["progress"] == 0 and not m["completed"] for m in by_id.values())


def test_finish_daily_mission_complete_and_claim(client, game: players):
    day = find_day_with("finish_daily", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    claim = client.post("/internal/me/missions/finish_daily/claim", headers=game.headers("ada"))
    assert claim.status_code == 409
    result = game.finish("ada", status="lost", score=0)
    assert any(m["mission_id"] == "finish_daily" for m in result["rewards"]["missions_completed"])
    xp_before = client.get("/internal/me/profile", headers=game.headers("ada")).json()["xp"]
    claim = client.post("/internal/me/missions/finish_daily/claim", headers=game.headers("ada"))
    assert claim.status_code == 200
    xp = get_catalogs().mission_by_id["finish_daily"].xp
    assert claim.json()["xp_gained"] == xp and claim.json()["mission"]["claimed"] is True
    assert client.get("/internal/me/profile", headers=game.headers("ada")).json()["xp"] == xp_before + xp
    again = client.post("/internal/me/missions/finish_daily/claim", headers=game.headers("ada"))
    assert again.status_code == 409


def test_progress_does_not_carry_to_next_day(client, game: players):
    day = find_day_with("play_3_practice", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    game.finish("ada", mode="practice", status="lost", score=0)
    game.finish("ada", mode="practice", status="abandoned", score=0)  # abandoned does not count
    by_id, _ = missions(client, game, "ada")
    assert by_id["play_3_practice"]["progress"] == 1
    set_day(day + timedelta(days=1))
    by_id, _ = missions(client, game, "ada")
    assert "play_3_practice" not in by_id or by_id["play_3_practice"]["progress"] == 0


def test_inactive_mission_claim_is_404(client, game: players):
    game.register("ada")
    active = {m.id for m, _ in active_missions(date(2026, 12, 2))}
    inactive = next(m.id for m in get_catalogs().daily_missions if m.id not in active)
    assert client.post(f"/internal/me/missions/{inactive}/claim", headers=game.headers("ada")).status_code == 404
    assert client.post("/internal/me/missions/does_not_exist/claim", headers=game.headers("ada")).status_code == 404


def test_follow_mission(client, game: players):
    day = find_day_with("follow_player", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    game.register("bob")
    client.post("/internal/follows/bob", headers=game.headers("ada"))
    by_id, _ = missions(client, game, "ada")
    assert by_id["follow_player"]["completed"] is True


def test_refollow_does_not_farm_follow_missions_or_feed(client, game: players):
    day = find_day_with("follow_player", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    game.register("bob")
    game.register("cy")
    for _ in range(3):  # follow / unfollow loop on the same player
        client.post("/internal/follows/bob", headers=game.headers("ada"))
        client.delete("/internal/follows/bob", headers=game.headers("ada"))
    by_id, weekly = missions(client, game, "ada")
    assert by_id["follow_player"]["progress"] == 1
    feed = client.get("/internal/profiles/ada/activity").json()["items"]
    assert [item["kind"] for item in feed].count("followed") == 1
    client.post("/internal/follows/cy", headers=game.headers("ada"))
    feed = client.get("/internal/profiles/ada/activity").json()["items"]
    assert [item["kind"] for item in feed].count("followed") == 2


def test_visit_country_mission_ignores_start_article(client, game: players):
    day = find_day_with("visit_country", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    game.finish("ada", mode="practice", route_titles=["Pac-Man", "Namco", "Rembrandt"], target_title="Rembrandt")
    assert missions(client, game, "ada")[0]["visit_country"]["completed"] is False
    game.finish("ada", mode="practice", route_titles=["Pac-Man", "Japan", "Rembrandt"], target_title="Rembrandt")
    assert missions(client, game, "ada")[0]["visit_country"]["completed"] is True


def test_missions_require_auth(client):
    assert client.get("/internal/me/missions").status_code == 401


def test_yesterdays_daily_finished_after_midnight_does_not_complete_todays_mission(client, game: players):
    from datetime import UTC, datetime

    today = find_day_with("finish_daily", date(2026, 12, 3))
    yesterday = today - timedelta(days=1)
    set_day(today, hour=0)
    game.register("ada")
    just_after_midnight = datetime(today.year, today.month, today.day, 0, 2, tzinfo=UTC)
    game.finish("ada", status="won", utc_date=yesterday, finished_at=just_after_midnight)
    by_id, _ = missions(client, game, "ada")
    assert by_id["finish_daily"]["completed"] is False
    game.finish("ada", status="won", utc_date=today, finished_at=just_after_midnight + timedelta(minutes=5))
    by_id, _ = missions(client, game, "ada")
    assert by_id["finish_daily"]["completed"] is True


def xp_of(client, game, nickname):
    return client.get("/internal/me/profile", headers=game.headers(nickname)).json()["xp"]


def test_unclaimed_daily_mission_is_credited_after_midnight(client, game: players):
    day = find_day_with("finish_daily", date(2026, 12, 2))
    set_day(day, hour=23)
    game.register("ada")
    game.finish("ada", status="won")
    by_id, _ = missions(client, game, "ada")
    assert by_id["finish_daily"]["completed"] and not by_id["finish_daily"]["claimed"]
    xp_before = xp_of(client, game, "ada")
    set_day(day + timedelta(days=1), hour=0)
    xp = get_catalogs().mission_by_id["finish_daily"].xp
    assert xp_of(client, game, "ada") == xp_before + xp
    assert xp_of(client, game, "ada") == xp_before + xp  # credited once


def test_current_period_missions_still_wait_for_the_claim(client, game: players):
    day = find_day_with("finish_daily", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    game.finish("ada", status="won")
    xp_before = xp_of(client, game, "ada")
    by_id, _ = missions(client, game, "ada")
    assert by_id["finish_daily"]["claimed"] is False and xp_of(client, game, "ada") == xp_before
    assert client.post("/internal/me/missions/finish_daily/claim", headers=game.headers("ada")).status_code == 200


def test_yesterdays_daily_completed_after_midnight_is_credited(client, game: players):
    from datetime import UTC, datetime

    yesterday = find_day_with("finish_daily", date(2026, 12, 2))
    today = yesterday + timedelta(days=1)
    set_day(today, hour=0)
    game.register("ada")
    xp_before = xp_of(client, game, "ada")
    result = game.finish("ada", status="won", utc_date=yesterday, finished_at=datetime(today.year, today.month, today.day, 0, 1, tzinfo=UTC))
    race_xp = result["rewards"]["xp_gained"]
    assert any(m["mission_id"] == "finish_daily" for m in result["rewards"]["missions_completed"])
    mission_xp = get_catalogs().mission_by_id["finish_daily"].xp
    assert xp_of(client, game, "ada") == xp_before + race_xp + mission_xp


def test_startup_sweep_credits_expired_missions(client, game: players):
    from app.clock import utc_now
    from app.db import session_scope
    from app.domain.progression import settle_all_expired_missions
    from app.models import user_mission_progress

    day = date(2026, 12, 2)
    game.register("ada")
    xp_before = xp_of(client, game, "ada")
    mission = get_catalogs().daily_missions[0]
    with session_scope() as session:
        session.add(user_mission_progress(user_id=game.ids["ada"], mission_id=mission.id, period_key="2026-11-20",
                                          progress=mission.target, target=mission.target, completed_at=utc_now()))
    with session_scope() as session:
        assert settle_all_expired_missions(session, day, utc_now()) == mission.xp
    with session_scope() as session:
        assert settle_all_expired_missions(session, day, utc_now()) == 0
    assert xp_of(client, game, "ada") == xp_before + mission.xp
