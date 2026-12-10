from datetime import UTC, date, datetime, timedelta

from app.domain.streaks import compute_streaks, effective_current_streak
from tests.conftest import players, set_day


def test_compute_streaks_units():
    assert compute_streaks([]) == (0, 0, None)
    d = date(2026, 12, 1)
    assert compute_streaks([d]) == (1, 1, d)
    days = [d - timedelta(days=i) for i in (0, 1, 2, 5, 6, 7, 8)]
    assert compute_streaks(days) == (3, 4, d)
    assert compute_streaks([d, d]) == (1, 1, d)


def test_effective_streak_lazy_reset():
    today = date(2026, 12, 10)
    assert effective_current_streak(5, today, today) == 5
    assert effective_current_streak(5, today - timedelta(days=1), today) == 5
    assert effective_current_streak(5, today - timedelta(days=2), today) == 0
    assert effective_current_streak(0, None, today) == 0


def streak(client, nickname):
    stats = client.get(f"/internal/profiles/{nickname}").json()["stats"]
    return stats["current_daily_streak"], stats["longest_daily_streak"]


def test_consecutive_days_build_a_streak_and_gap_resets(client, game: players):
    game.register("ada")
    start = date(2026, 12, 1)
    for offset in range(3):
        set_day(start + timedelta(days=offset))
        game.finish("ada")
    assert streak(client, "ada") == (3, 3)
    set_day(start + timedelta(days=4))  # Dec 4 missed -> lazily reset when read on Dec 5
    assert streak(client, "ada") == (0, 3)
    game.finish("ada")
    assert streak(client, "ada") == (1, 3)


def test_streak_alive_until_end_of_next_utc_day(client, game: players):
    game.register("ada")
    set_day(date(2026, 12, 1))
    game.finish("ada")
    set_day(date(2026, 12, 2), hour=23)
    stats = client.get("/internal/profiles/ada").json()["stats"]
    assert stats["current_daily_streak"] == 1 and stats["streak_at_risk"] is True
    set_day(date(2026, 12, 3), hour=0)
    assert streak(client, "ada") == (0, 1)


def test_streak_across_utc_midnight(client, game: players):
    game.register("ada")
    late = datetime(2026, 12, 1, 23, 59, 30, tzinfo=UTC)
    early = datetime(2026, 12, 2, 0, 0, 30, tzinfo=UTC)
    set_day(date(2026, 12, 2))
    game.finish("ada", utc_date=date(2026, 12, 1), finished_at=late)
    game.finish("ada", utc_date=date(2026, 12, 2), finished_at=early)
    assert streak(client, "ada") == (2, 2)


def test_lost_and_expired_count_but_abandoned_and_practice_do_not(client, game: players):
    game.register("ada")
    start = date(2026, 12, 1)
    set_day(start)
    game.finish("ada", status="lost", score=0)
    set_day(start + timedelta(days=1))
    game.finish("ada", status="expired", score=0)
    game.finish("ada", mode="practice", status="won")
    assert streak(client, "ada") == (2, 2)
    set_day(start + timedelta(days=2))
    game.finish("ada", status="abandoned", score=0)
    assert streak(client, "ada") == (2, 2)
    set_day(start + timedelta(days=3))
    assert streak(client, "ada") == (0, 2)


def test_out_of_order_replay_recomputes(client, game: players):
    game.register("ada")
    set_day(date(2026, 12, 3))
    for day in (date(2026, 12, 3), date(2026, 12, 1), date(2026, 12, 2)):
        game.finish("ada", utc_date=day, finished_at=datetime(day.year, day.month, day.day, 10, tzinfo=UTC))
    assert streak(client, "ada") == (3, 3)


def test_streak_achievement_and_record_activity(client, game: players):
    game.register("ada")
    start = date(2026, 11, 1)
    for offset in range(7):
        set_day(start + timedelta(days=offset))
        game.finish("ada")
    achievements = {a["achievement_id"]: a for a in client.get("/internal/profiles/ada/achievements").json()["items"]}
    assert achievements["streak_3"]["unlocked"] and achievements["streak_7"]["unlocked"]
    assert not achievements["streak_30"]["unlocked"] and achievements["streak_30"]["progress"] == 7
    kinds = [item["kind"] for item in client.get("/internal/profiles/ada/activity?limit=50").json()["items"]]
    assert "new_streak_record" in kinds
    medals = client.get("/internal/profiles/ada").json()["medals"]
    assert any(m["medal_id"] == "flame_7" for m in medals)


def test_heatmap_last_365_days(client, game: players):
    game.register("ada")
    set_day(date(2025, 12, 1))
    game.finish("ada")  # older than 365 days when read below
    set_day(date(2026, 11, 30))
    game.finish("ada", status="lost", score=0)
    set_day(date(2026, 12, 1))
    game.finish("ada")
    heatmap = client.get("/internal/profiles/ada/heatmap").json()
    assert len(heatmap["days"]) == 365 and heatmap["end_date"] == "2026-12-01"
    assert heatmap["daily_dates"] == ["2026-11-30", "2026-12-01"]
    assert heatmap["days"][-1]["value"] == 2 and heatmap["days"][-2]["value"] == 1
    assert heatmap["current_daily_streak"] == 2
