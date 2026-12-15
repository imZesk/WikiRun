import uuid

from tests.conftest import players


def stats_of(client, nickname):
    return client.get(f"/internal/profiles/{nickname}").json()["stats"]


def test_same_event_id_is_applied_once(client, game: players):
    game.register("ada")
    event_id = str(uuid.uuid4())
    first = game.finish("ada", event_id=event_id, attempt_id=str(uuid.uuid4()))
    assert first["status"] == "processed"
    replay = game.send("attempt_finished", {"attempt_id": str(uuid.uuid4()), "user_id": game.ids["ada"], "nickname": "ada",
                                            "mode": "daily", "status": "won", "score": 900, "hops": 2, "elapsed_ms": 1000,
                                            "hints_used": 0, "utc_date": "2026-12-02", "start_title": "A", "target_title": "B",
                                            "route_titles": [], "finished_at": "2026-12-02T12:00:00Z"}, event_id)
    assert replay.status_code == 200 and replay.json()["status"] == "duplicate"
    stats = stats_of(client, "ada")
    assert stats["races_total"] == 1 and stats["daily_won"] == 1 and stats["best_score"] == 800


def test_same_attempt_under_new_event_id_is_not_double_counted(client, game: players):
    game.register("ada")
    attempt_id = str(uuid.uuid4())
    game.finish("ada", attempt_id=attempt_id)
    again = game.finish("ada", attempt_id=attempt_id)
    assert again["status"] == "duplicate"
    assert stats_of(client, "ada")["races_total"] == 1


def test_duplicate_registration_event_is_harmless(client, game: players):
    user_id = str(uuid.uuid4())
    payload = {"user_id": user_id, "nickname": "grace", "country_code": "ES", "region_code": "ES-CE"}
    event_id = str(uuid.uuid4())
    assert game.send("user_registered", payload, event_id).json()["status"] == "processed"
    assert game.send("user_registered", payload, event_id).json()["status"] == "duplicate"
    profile = client.get("/internal/profiles/grace").json()
    assert profile["country"]["code"] == "ES"
    assert profile["region"] == {"code": "ES-CE", "name": "Ceuta", "kind": "autonomous_city", "flag_url": "/flags/regions/es/es-ce.svg"}


def test_unknown_event_type_is_acknowledged_and_ignored(game: players):
    response = game.send("something_new", {"x": 1})
    assert response.status_code == 200 and response.json()["status"] == "ignored"


def test_invalid_payload_is_rejected_without_marking_processed(client, game: players):
    event_id = str(uuid.uuid4())
    bad = game.send("user_registered", {"user_id": "not-a-uuid", "nickname": "x"}, event_id)
    assert bad.status_code == 422
    assert bad.json()["error"] == "validation_error"
    fixed = game.send("user_registered", {"user_id": str(uuid.uuid4()), "nickname": "fixed", "country_code": "DE"}, event_id)
    assert fixed.json()["status"] == "processed"


def test_bad_envelope_rejected(client):
    response = client.post("/internal/events", json={"event_id": "nope", "event_type": "user_registered", "payload": {}})
    assert response.status_code == 422


def test_attempt_before_registration_creates_profile_then_registration_fills_location(client, game: players):
    user_id = str(uuid.uuid4())
    game.ids["late"] = user_id
    game.finish("late")
    assert client.get("/internal/profiles/late").json()["country"] is None
    game.send("user_registered", {"user_id": user_id, "nickname": "late", "country_code": "PT", "region_code": None})
    profile = client.get("/internal/profiles/late").json()
    assert profile["country"]["code"] == "PT" and profile["stats"]["races_total"] == 1


def test_invalid_location_in_event_is_stored_as_null(client, game: players):
    game.send("user_registered", {"user_id": str(uuid.uuid4()), "nickname": "odd", "country_code": "ES", "region_code": None})
    assert client.get("/internal/profiles/odd").json()["country"] is None


def test_stats_aggregation(client, game: players):
    game.register("ada")
    game.finish("ada", mode="practice", status="won", score=700, hops=5, elapsed_ms=50_000, hints_used=1)
    game.finish("ada", mode="practice", status="abandoned", score=0, hops=2, elapsed_ms=10_000)
    game.finish("ada", mode="daily", status="won", score=900, hops=3, elapsed_ms=40_000)
    stats = stats_of(client, "ada")
    assert stats["races_total"] == 3
    assert stats["practice_played"] == 1 and stats["practice_won"] == 1  # an abandoned practice race is not "played"
    assert stats["daily_played"] == 1 and stats["daily_won"] == 1
    assert stats["wins_total"] == 2 and stats["win_rate"] == round(2 / 3, 4)
    assert stats["best_score"] == 900 and stats["fastest_win_ms"] == 40_000 and stats["fewest_hops_win"] == 3
    assert stats["avg_hops_won"] == 4.0 and stats["total_clicks"] == 10 and stats["total_time_ms"] == 100_000
    assert stats["hints_used_total"] == 1


def test_xp_rules_for_daily_and_practice(client, game: players):
    game.register("ada")
    rewards = game.finish("ada", mode="practice", status="won", elapsed_ms=200_000, hops=8)["rewards"]
    assert {"reason": "practice_won", "xp": 25} in rewards["xp_breakdown"]
    rewards = game.finish("ada", mode="daily", status="won", score=845, elapsed_ms=200_000, hops=8)["rewards"]
    assert {"reason": "daily_completed", "xp": 50} in rewards["xp_breakdown"]
    assert {"reason": "daily_won", "xp": 100 + 84} in rewards["xp_breakdown"]


def test_rewards_endpoint_for_result_page(client, game: players):
    game.register("ada")
    game.register("bob")
    attempt_id = str(uuid.uuid4())
    assert client.get(f"/internal/me/rewards/{attempt_id}", headers=game.headers("ada")).status_code == 404
    game.finish("ada", attempt_id=attempt_id)
    rewards = client.get(f"/internal/me/rewards/{attempt_id}", headers=game.headers("ada")).json()
    assert rewards["xp_gained"] > 0 and any(a["achievement_id"] == "first_win" for a in rewards["achievements_unlocked"])
    assert client.get(f"/internal/me/rewards/{attempt_id}", headers=game.headers("bob")).status_code == 404


def test_late_registration_event_keeps_real_signup_time(client, game):
    import uuid
    from datetime import timedelta

    from app import clock

    user_id = str(uuid.uuid4())
    game.ids["late"] = user_id
    registered_at = clock.utc_now() - timedelta(hours=2)
    game.finish("late", mode="practice")
    response = game.send("user_registered", {"user_id": user_id, "nickname": "late", "country_code": "JP", "region_code": None,
                                             "registered_at": registered_at.isoformat()})
    assert response.status_code == 200
    body = client.get("/internal/profiles/late").json()
    assert body["country"]["code"] == "JP"
    assert body["created_at"].startswith(registered_at.isoformat()[:19])


def test_abandoned_practice_does_not_count_towards_practice_achievements(client, game: players):
    game.register("ada")
    for _ in range(25):
        game.finish("ada", mode="practice", status="abandoned", score=0, hops=0)
    stats = stats_of(client, "ada")
    assert stats["practice_played"] == 0 and stats["races_total"] == 25
    unlocked = {a["achievement_id"] for a in client.get("/internal/profiles/ada/achievements").json()["items"] if a.get("unlocked")}
    assert "practice_25" not in unlocked


def test_practice_played_recount_migration_runs_once(client, game: players):
    from app.db import session_scope
    from app.domain.progression import recount_practice_played
    from app.models import processed_event, user_stats

    user_id = game.register("ada")
    game.finish("ada", mode="practice", status="lost", score=0)
    game.finish("ada", mode="practice", status="abandoned", score=0)
    with session_scope() as session:  # the marker was written at start-up; simulate data from before the fix
        session.delete(session.get(processed_event, "migration_practice_played_v1"))
        session.get(user_stats, user_id).practice_played = 2
    with session_scope() as session:
        assert recount_practice_played(session) == 1
    assert stats_of(client, "ada")["practice_played"] == 1
    with session_scope() as session:
        session.get(user_stats, user_id).practice_played = 5
        assert recount_practice_played(session) is None  # already ran
