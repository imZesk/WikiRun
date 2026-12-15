"""Themed dailies: one completion per (user, UTC day, theme), streaks count a day once, per-theme finishers,
theme achievements and missions, backward compatibility with events that carry no theme."""

from datetime import date, timedelta

from app.domain.missions import daily_missions_for, weekly_missions_for
from tests.conftest import players, set_day

themes = ["general", "video_games", "pop_culture", "science_nature", "history_geography"]


def stats_of(client, nickname):
    return client.get(f"/internal/profiles/{nickname}").json()["stats"]


def unlocked(client, nickname):
    items = client.get(f"/internal/profiles/{nickname}/achievements").json()["items"]
    return {item["achievement_id"]: item for item in items}


def test_two_themes_same_day_count_as_two_dailies_but_one_streak_day(client, game: players):
    game.register("ada")
    set_day(date(2026, 12, 1))
    game.finish("ada", theme="general")
    second = game.finish("ada", theme="video_games")
    stats = stats_of(client, "ada")
    assert stats["daily_completed"] == 2 and stats["daily_won"] == 2
    assert stats["current_daily_streak"] == 1 and stats["longest_daily_streak"] == 1
    assert second["rewards"]["theme"] == "video_games" and second["rewards"]["theme_label"] == "Video games"
    set_day(date(2026, 12, 2))
    game.finish("ada", theme="pop_culture", status="expired", score=0)
    stats = stats_of(client, "ada")
    assert stats["daily_completed"] == 3 and stats["current_daily_streak"] == 2 and stats["longest_daily_streak"] == 2


def test_abandoned_themed_daily_does_not_count(client, game: players):
    game.register("ada")
    game.finish("ada", theme="science_nature", status="abandoned", score=0)
    stats = stats_of(client, "ada")
    assert stats["daily_completed"] == 0 and stats["current_daily_streak"] == 0
    assert client.get("/internal/leaderboards/today_finishers?theme=science_nature").json()["total"] == 0


def test_events_without_or_with_unknown_theme_are_general(client, game: players):
    game.register("ada")
    game.register("bob")
    game.finish("ada")  # no theme field at all (pre-theme event)
    game.finish("bob", theme="cooking")
    board = client.get("/internal/leaderboards/today_finishers").json()
    assert board["theme"] == "general" and board["theme_label"] == "General" and board["total"] == 2
    assert {item["theme"] for item in board["items"]} == {"general"}
    attempts = client.get("/internal/profiles/ada/attempts").json()["items"]
    assert attempts[0]["theme"] == "general" and attempts[0]["theme_label"] == "General"


def test_today_finishers_per_theme(client, game: players):
    for name in ("ada", "bob", "cyd"):
        game.register(name)
    first = game.finish("ada", theme="video_games")
    game.finish("bob", theme="video_games", status="expired", score=0)
    game.finish("cyd", theme="general")
    games = client.get("/internal/leaderboards/today_finishers?theme=video_games").json()
    assert games["theme"] == "video_games" and games["theme_label"] == "Video games" and games["total"] == 2
    assert [item["player"]["nickname"] for item in games["items"]] == ["ada", "bob"]
    assert all(item["theme"] == "video_games" and item["attempt_id"] for item in games["items"])
    assert first["rewards"]["daily_rank"] == 1
    general = client.get("/internal/leaderboards/today_finishers").json()
    assert [item["player"]["nickname"] for item in general["items"]] == ["cyd"]
    assert client.get("/internal/leaderboards/today_finishers?theme=cooking").status_code == 422


def test_rank_and_podium_are_per_theme(client, game: players):
    for name in ("ada", "bob"):
        game.register(name)
    game.finish("ada", theme="general", score=900)
    result = game.finish("bob", theme="pop_culture", score=100)
    assert result["rewards"]["daily_rank"] == 1  # first finisher of the pop culture daily


def test_profile_attempts_carry_the_theme(client, game: players):
    game.register("ada")
    game.finish("ada", theme="history_geography")
    game.finish("ada", mode="practice", theme="science_nature")
    items = client.get("/internal/profiles/ada/attempts").json()["items"]
    assert {(item["mode"], item["theme"]) for item in items} == {("daily", "history_geography"), ("practice", "science_nature")}
    assert {item["theme_label"] for item in items} == {"History & geography", "Science & nature"}


def test_player_one_and_pop_quiz(client, game: players):
    game.register("ada")
    game.finish("ada", theme="video_games", status="expired", score=0)
    assert not unlocked(client, "ada")["player_one"]["unlocked"]
    game.finish("ada", mode="practice", theme="video_games")  # practice never counts
    assert not unlocked(client, "ada")["player_one"]["unlocked"]
    set_day(date(2026, 12, 3))
    game.finish("ada", theme="video_games")
    game.finish("ada", theme="pop_culture")
    achievements = unlocked(client, "ada")
    assert achievements["player_one"]["unlocked"] and achievements["pop_quiz"]["unlocked"]
    assert achievements["player_one"]["icon_url"] == "/medals/achievement_player_one_bronze.svg"


def test_theme_explorer_across_days_and_full_house_on_one_day(client, game: players):
    game.register("ada")
    game.register("bob")
    start = date(2026, 12, 1)
    for offset, theme in enumerate(themes):
        set_day(start + timedelta(days=offset))
        game.finish("ada", theme=theme, status="expired" if offset % 2 else "won")
    achievements = unlocked(client, "ada")
    assert achievements["theme_explorer"]["unlocked"]
    assert not achievements["full_house"]["unlocked"] and achievements["full_house"]["progress"] == 1
    for theme in themes[:4]:
        game.finish("bob", theme=theme)
    progress = unlocked(client, "bob")
    assert progress["theme_explorer"]["progress"] == 4 and progress["full_house"]["progress"] == 4
    game.finish("bob", theme=themes[4])
    progress = unlocked(client, "bob")
    assert progress["full_house"]["unlocked"] and progress["theme_explorer"]["unlocked"]
    assert stats_of(client, "bob")["current_daily_streak"] == 1


def test_double_feature_mission_counts_different_themes(client, game: players):
    day = next(date(2026, 12, 1) + timedelta(days=offset) for offset in range(400)
               if "two_themes" in {m.id for m in daily_missions_for(date(2026, 12, 1) + timedelta(days=offset))})
    set_day(day)
    game.register("ada")
    game.finish("ada", theme="general")
    mission = next(m for m in client.get("/internal/me/missions", headers=game.headers("ada")).json()["daily"] if m["mission_id"] == "two_themes")
    assert mission["progress"] == 1 and not mission["completed"]
    game.finish("ada", theme="general", attempt_id=None)  # a second event for the same theme/day is not a new completion
    game.finish("ada", theme="science_nature")
    mission = next(m for m in client.get("/internal/me/missions", headers=game.headers("ada")).json()["daily"] if m["mission_id"] == "two_themes")
    assert mission["progress"] == 2 and mission["completed"]


def test_five_day_week_counts_days_not_themes(client, game: players):
    monday = next(date(2026, 11, 30) + timedelta(weeks=week) for week in range(200)
                  if "weekly_daily_5" in {m.id for m in weekly_missions_for(date(2026, 11, 30) + timedelta(weeks=week))})
    set_day(monday)
    game.register("ada")
    for theme in themes:
        game.finish("ada", theme=theme)
    weekly = client.get("/internal/me/missions", headers=game.headers("ada")).json()["weekly"]
    mission = next(m for m in weekly if m["mission_id"] == "weekly_daily_5")
    assert mission["progress"] == 1 and not mission["completed"]


def test_heatmap_shows_the_best_result_of_the_day(client, game: players):
    game.register("ada")
    game.finish("ada", theme="general", status="expired", score=0)
    game.finish("ada", theme="video_games", score=640)
    heatmap = client.get("/internal/profiles/ada/heatmap").json()
    today = heatmap["days"][-1]
    assert today["status"] == "won" and today["score"] == 640 and today["themes_completed"] == 2 and today["value"] == 2
    assert heatmap["total_completed"] == 1
