import uuid
from datetime import date

from app.config import get_settings
from tests.conftest import players, set_day
from tests.test_missions import find_day_with, missions


def arena(game: players, nickname: str, *, result: str = "win", opponent_kind: str = "human", opponent: str | None = "bob",
          rank_id: str = "stub", rank_before_id: str = "stub", delta: int = 12, match_id: str | None = None,
          event_id: str | None = None, **extra):
    payload = {"match_id": match_id or str(uuid.uuid4()), "user_id": game.ids[nickname], "nickname": nickname,
               "opponent_kind": opponent_kind, "opponent_user_id": None if opponent_kind == "bot" else str(uuid.uuid4()),
               "opponent_nickname": "wikibot" if opponent_kind == "bot" else opponent, "result": result,
               "reason": "arrived" if result == "win" else "time", "delta": delta, "display_before": 1000,
               "display_after": 1000 + delta, "rank_id": rank_id, "rank_before_id": rank_before_id, "placement_left": 0,
               "clicks": 6, "finished_at": "2026-12-02T12:00:00Z", **extra}
    response = game.send("arena_match_finished", payload, event_id)
    assert response.status_code == 200, response.text
    return response.json()


def feed(client, nickname):
    return client.get(f"/internal/profiles/{nickname}/activity?limit=50").json()["items"]


def unlocked(client, nickname):
    return {a["achievement_id"] for a in client.get(f"/internal/profiles/{nickname}/achievements").json()["items"] if a["unlocked"]}


def test_arena_event_processed_and_deduplicated(client, game: players):
    game.register("ada")
    event_id = str(uuid.uuid4())
    assert arena(game, "ada", event_id=event_id, some_future_field={"x": 1})["status"] == "processed"
    assert arena(game, "ada", event_id=event_id)["status"] == "duplicate"
    match_id = str(uuid.uuid4())
    arena(game, "ada", match_id=match_id, result="loss")
    assert arena(game, "ada", match_id=match_id, result="loss")["status"] == "duplicate"
    assert len([i for i in feed(client, "ada") if i["kind"] == "arena_won"]) == 1


def test_arena_payload_with_only_required_fields(client, game: players):
    game.register("ada")
    response = game.send("arena_match_finished", {"match_id": str(uuid.uuid4()), "user_id": game.ids["ada"], "result": "draw"})
    assert response.status_code == 200 and response.json()["status"] == "processed"
    bad = game.send("arena_match_finished", {"match_id": "nope", "user_id": game.ids["ada"], "result": "win"})
    assert bad.status_code == 422


def test_arena_win_feed_items(client, game: players):
    game.register("ada")
    arena(game, "ada", opponent="bob", delta=15)
    arena(game, "ada", opponent_kind="bot", delta=6)
    arena(game, "ada", result="loss", delta=-10)
    arena(game, "ada", result="draw", delta=0)
    wins = [i["payload"] for i in feed(client, "ada") if i["kind"] == "arena_won"]
    assert len(wins) == 2
    by_kind = {w["opponent_kind"]: w for w in wins}
    assert by_kind["human"]["opponent_nickname"] == "bob" and by_kind["human"]["delta"] == 15
    assert by_kind["bot"]["opponent_nickname"] == "wikibot" and set(by_kind["bot"]) == {"match_id", "opponent_kind", "opponent_nickname", "delta"}


def test_arena_rank_up_feed(client, game: players):
    game.register("ada")
    arena(game, "ada", result="loss", rank_before_id="unranked", rank_id="unranked")
    arena(game, "ada", rank_before_id="unranked", rank_id="start")  # placement finished
    arena(game, "ada", rank_before_id="start", rank_id="start")
    arena(game, "ada", rank_before_id="start", rank_id="c_class")
    arena(game, "ada", result="loss", rank_before_id="c_class", rank_id="start")  # demotion: silent
    arena(game, "ada", rank_before_id="start", rank_id="mystery")  # unknown id: silent
    ups = [i["payload"] for i in feed(client, "ada") if i["kind"] == "arena_rank_up"][::-1]
    assert [(u["rank_before_id"], u["rank_id"], u["placement"]) for u in ups] == [("unranked", "start", True), ("start", "c_class", False)]


def test_opening_move_and_beat_the_machine(client, game: players):
    game.register("ada")
    arena(game, "ada", result="loss", opponent_kind="bot")
    assert not {"arena_opening_move", "arena_beat_the_machine"} & unlocked(client, "ada")
    rewards = arena(game, "ada", opponent="bob")["rewards"]
    assert [a["achievement_id"] for a in rewards["achievements_unlocked"]] == ["arena_opening_move"]
    assert rewards["achievements_unlocked"][0]["icon_url"] == "/medals/achievement_arena_opening_move.svg"
    assert "arena_beat_the_machine" not in unlocked(client, "ada")
    arena(game, "ada", opponent_kind="bot")
    assert "arena_beat_the_machine" in unlocked(client, "ada")
    unlocked_feed = {i["payload"]["achievement_id"] for i in feed(client, "ada") if i["kind"] == "achievement_unlocked"}
    assert {"arena_opening_move", "arena_beat_the_machine"} <= unlocked_feed


def test_good_article_and_featured_ranks(client, game: players):
    game.register("ada")
    arena(game, "ada", rank_before_id="b_class", rank_id="b_class")
    assert not {"arena_good_article", "arena_featured"} & unlocked(client, "ada")
    arena(game, "ada", result="loss", rank_before_id="b_class", rank_id="a_class")
    assert "arena_good_article" in unlocked(client, "ada") and "arena_featured" not in unlocked(client, "ada")
    arena(game, "ada", rank_before_id="a_class", rank_id="featured")
    assert "arena_featured" in unlocked(client, "ada")
    items = {a["achievement_id"]: a for a in client.get("/internal/profiles/ada/achievements").json()["items"]}
    assert items["arena_featured"]["tier"] == "gold" and items["arena_featured"]["progress"] == 1


def test_weekly_arena_mission_counts_every_result(client, game: players):
    day = find_day_with("weekly_arena_5", date(2026, 12, 2))
    set_day(day)
    game.register("ada")
    finished = f"{day.isoformat()}T12:00:00Z"
    for result in ("win", "loss", "draw", "loss"):
        arena(game, "ada", result=result, finished_at=finished)
    by_id, _ = missions(client, game, "ada")
    assert by_id["weekly_arena_5"]["progress"] == 4 and not by_id["weekly_arena_5"]["completed"]
    rewards = arena(game, "ada", result="loss", finished_at=finished)["rewards"]
    assert any(m["mission_id"] == "weekly_arena_5" for m in rewards["missions_completed"])


def test_arena_leaves_race_stats_streaks_and_wins_alone(client, game: players):
    game.register("ada")
    game.finish("ada")
    before = client.get("/internal/profiles/ada").json()["stats"]
    for _ in range(3):
        arena(game, "ada", opponent_kind="bot")
    after = client.get("/internal/profiles/ada").json()["stats"]
    for key in ("races_total", "daily_played", "daily_completed", "daily_won", "practice_played", "practice_won", "wins_total",
                "current_daily_streak", "longest_daily_streak", "last_daily_date", "total_clicks"):
        assert after[key] == before[key], key
    # only the arena achievement XP was added, no per-match XP
    assert after["xp"] - before["xp"] == 50 + 50


def test_duel_attempt_finished_is_ignored(client, game: players):
    game.register("ada")
    response = game.send("attempt_finished", {"attempt_id": str(uuid.uuid4()), "user_id": game.ids["ada"], "nickname": "ada",
                                              "mode": "duel", "status": "won", "score": 900, "hops": 2, "elapsed_ms": 1000,
                                              "hints_used": 0, "utc_date": "2026-12-02", "start_title": "A", "target_title": "B",
                                              "route_titles": [], "finished_at": "2026-12-02T12:00:00Z"})
    assert response.status_code == 200 and response.json()["status"] == "ignored"
    stats = client.get("/internal/profiles/ada").json()["stats"]
    assert stats["races_total"] == 0 and stats["current_daily_streak"] == 0 and stats["xp"] == 0
    assert unlocked(client, "ada") == set() and feed(client, "ada") == []


def test_player_cards(client, game: players):
    ada = game.register("ada", country_code="ES", region_code="ES-MD")
    bob = game.register("bob", country_code=None)
    client.patch("/internal/me/profile", json={"display_name": "Ada L."}, headers=game.headers("ada"))
    ids = ",".join([bob, "not-a-uuid", ada, str(uuid.uuid4()), ada])
    items = client.get(f"/internal/players/cards?user_ids={ids}").json()["items"]
    assert items == [
        {"user_id": bob, "nickname": "bob", "display_name": "bob", "avatar_url": None, "accent_color": "blue", "country_code": None},
        {"user_id": ada, "nickname": "ada", "display_name": "Ada L.", "avatar_url": None, "accent_color": "blue", "country_code": "ES"},
    ]
    assert client.get("/internal/players/cards").json() == {"items": []}
    too_many = ",".join(str(uuid.uuid4()) for _ in range(101))
    assert client.get(f"/internal/players/cards?user_ids={too_many}").status_code == 422


def test_player_cards_require_internal_token(client, game: players, monkeypatch):
    ada = game.register("ada")
    monkeypatch.setattr(get_settings(), "internal_api_token", "s3cret")
    assert client.get(f"/internal/players/cards?user_ids={ada}").status_code == 401
    assert client.get(f"/internal/players/cards?user_ids={ada}", headers={"X-Internal-Token": "wrong"}).status_code == 401
    ok = client.get(f"/internal/players/cards?user_ids={ada}", headers={"X-Internal-Token": "s3cret"})
    assert ok.status_code == 200 and ok.json()["items"][0]["nickname"] == "ada"
