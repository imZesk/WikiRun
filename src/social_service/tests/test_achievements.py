from datetime import UTC, date, datetime, timedelta

from app.domain.levels import level_for_xp, level_progress
from tests.conftest import players, set_day


def unlocked(client, nickname):
    return {a["achievement_id"] for a in client.get(f"/internal/profiles/{nickname}/achievements").json()["items"] if a["unlocked"]}


def test_level_curve():
    assert [level_for_xp(x) for x in (0, 99, 100, 399, 400, 899, 900, 10_000)] == [1, 1, 2, 2, 3, 3, 4, 11]
    progress = level_progress(150)
    assert progress == {"level": 2, "xp": 150, "xp_into_level": 50, "xp_for_next_level": 300, "level_start_xp": 100, "next_level_xp": 400}


def test_first_daily_win_unlocks_and_levels_up(client, game: players):
    game.register("ada")
    rewards = game.finish("ada", score=800, elapsed_ms=120_000, hops=5)["rewards"]
    ids = {a["achievement_id"] for a in rewards["achievements_unlocked"]}
    assert {"first_daily", "first_win", "early_bird", "top_3_daily"} <= ids
    assert "speedrunner_60" not in ids and "three_clicks" not in ids
    assert rewards["leveled_up"] is True and rewards["level_after"] >= 2
    assert rewards["xp_total"] == rewards["xp_gained"]
    feed_kinds = {item["kind"] for item in client.get("/internal/profiles/ada/activity").json()["items"]}
    assert {"won_daily", "achievement_unlocked", "level_up"} <= feed_kinds


def test_speed_and_clicks_achievements(client, game: players):
    game.register("ada")
    game.finish("ada", mode="practice", elapsed_ms=45_000, hops=3)
    assert {"speedrunner_60", "three_clicks"} <= unlocked(client, "ada")
    assert "speedrunner_30" not in unlocked(client, "ada")
    game.finish("ada", mode="practice", elapsed_ms=29_999, hops=6)
    assert "speedrunner_30" in unlocked(client, "ada")
    game.finish("ada", mode="practice", status="lost", elapsed_ms=1_000, hops=1, score=0)


def test_lost_fast_race_unlocks_nothing_speedy(client, game: players):
    game.register("ada")
    game.finish("ada", mode="practice", status="abandoned", elapsed_ms=1_000, hops=1, score=0)
    assert unlocked(client, "ada") == set()


def test_one_shot_needs_shortest_hops(client, game: players):
    game.register("ada")
    game.finish("ada", mode="practice", hops=3)
    assert "one_shot" not in unlocked(client, "ada")
    game.finish("ada", mode="practice", hops=4, shortest_hops=3)
    assert "one_shot" not in unlocked(client, "ada")
    game.finish("ada", mode="practice", hops=3, shortest_hops=3)
    assert "one_shot" in unlocked(client, "ada")


def test_no_hints_and_globetrotter_progress(client, game: players):
    game.register("ada")
    for index in range(10):
        game.finish("ada", mode="practice", hints_used=1 if index == 0 else 0, target_title="Germany" if index % 2 else "Rembrandt")
    items = {a["achievement_id"]: a for a in client.get("/internal/profiles/ada/achievements").json()["items"]}
    assert items["no_hints_10"]["progress"] == 9 and not items["no_hints_10"]["unlocked"]
    assert items["globetrotter"]["progress"] == 5
    game.finish("ada", mode="practice", target_title="United States")
    assert "no_hints_10" in unlocked(client, "ada")


def test_early_bird_only_first_ten(client, game: players):
    base = datetime(2026, 12, 2, 0, 10, tzinfo=UTC)
    for index in range(12):
        nickname = f"p{index:02d}"
        game.register(nickname)
        game.finish(nickname, status="lost", score=0, finished_at=base + timedelta(minutes=index), attempt_id=f"00000000-0000-4000-8000-{index:012d}")
    assert "early_bird" in unlocked(client, "p09")
    assert "early_bird" not in unlocked(client, "p10")
    finishers = client.get("/internal/leaderboards/today_finishers").json()
    assert finishers["total"] == 12 and finishers["items"][0]["player"]["nickname"] == "p00"
    assert "route_titles" not in finishers["items"][0]
    # each row carries the attempt to replay (the replay endpoint applies the spoiler rule)
    assert finishers["items"][0]["attempt_id"] == "00000000-0000-4000-8000-000000000000"


def test_top_3_daily_by_score(client, game: players):
    base = datetime(2026, 12, 2, 1, 0, tzinfo=UTC)
    scores = [900, 950, 980, 700, 990]
    for index, score in enumerate(scores):
        game.register(f"s{index}")
        game.finish(f"s{index}", score=score, finished_at=base + timedelta(minutes=index))
    assert "top_3_daily" in unlocked(client, "s2")
    assert "top_3_daily" not in unlocked(client, "s3")  # 700 is 4th when it finishes
    assert "top_3_daily" in unlocked(client, "s4")


def test_marathon_and_practice_counts(client, game: players):
    game.register("ada")
    for _ in range(25):
        game.finish("ada", mode="practice", status="lost", score=0, hops=20)
    assert {"practice_25", "marathon"} <= unlocked(client, "ada")


def test_customiser(client, game: players, png_bytes):
    game.register("ada")
    headers = game.headers("ada")
    client.patch("/internal/me/profile", json={"bio": "hello"}, headers=headers)
    client.post("/internal/me/avatar", files={"file": ("a.png", png_bytes(300, 300), "image/png")}, headers=headers)
    assert "customiser" not in unlocked(client, "ada")
    client.post("/internal/me/banner", files={"file": ("b.png", png_bytes(1600, 600), "image/png")}, headers=headers)
    assert "customiser" in unlocked(client, "ada")


def test_achievement_catalog_has_around_twenty(client):
    items = client.get("/internal/achievements").json()["items"]
    assert len(items) >= 20
    assert {item["tier"] for item in items} == {"bronze", "silver", "gold"}
    assert all(item["icon_url"].startswith("/medals/") for item in items)
    arena = {item["achievement_id"]: item["icon_url"] for item in items if item["achievement_id"].startswith("arena_")}
    assert arena == {name: f"/medals/achievement_{name}.svg"
                     for name in ("arena_opening_move", "arena_beat_the_machine", "arena_good_article", "arena_featured")}


def test_level_up_in_feed_only_once_per_level(client, game: players):
    game.register("ada")
    set_day(date(2026, 12, 2))
    game.finish("ada")
    levels = [i["payload"]["level"] for i in client.get("/internal/profiles/ada/activity?limit=50").json()["items"] if i["kind"] == "level_up"]
    assert len(levels) == len(set(levels))
