import uuid
from datetime import date, timedelta

from tests.conftest import players, set_day


def test_follow_rules(client, game: players):
    game.register("ada")
    game.register("bob")
    a = game.headers("ada")
    assert client.post("/internal/follows/ada", headers=a).status_code == 422
    assert client.post("/internal/follows/nobody", headers=a).status_code == 404
    assert client.post("/internal/follows/bob").status_code == 401
    first = client.post("/internal/follows/BOB", headers=a).json()
    assert first == {"nickname": "bob", "is_following": True, "is_friend": False, "created": True}
    again = client.post("/internal/follows/bob", headers=a).json()
    assert again["created"] is False
    assert client.get("/internal/profiles/bob").json()["followers_count"] == 1
    back = client.post("/internal/follows/ada", headers=game.headers("bob")).json()
    assert back["is_friend"] is True
    view = client.get("/internal/profiles/bob", headers=a).json()
    assert view["is_following"] and view["follows_you"] and view["is_friend"]
    anon = client.get("/internal/profiles/bob").json()
    assert anon["is_following"] is False and anon["is_friend"] is False
    followers = client.get("/internal/profiles/bob/followers").json()
    assert followers["total"] == 1 and followers["items"][0]["nickname"] == "ada"
    assert client.get("/internal/profiles/ada/following").json()["items"][0]["nickname"] == "bob"
    gone = client.delete("/internal/follows/bob", headers=a).json()
    assert gone["deleted"] is True
    assert client.delete("/internal/follows/bob", headers=a).json()["deleted"] is False
    assert client.get("/internal/profiles/bob", headers=a).json()["is_friend"] is False


def test_social_achievements(client, game: players):
    game.register("star")
    for index in range(5):
        game.register(f"fan{index}")
        client.post("/internal/follows/star", headers=game.headers(f"fan{index}"))
    for index in range(5):
        client.post(f"/internal/follows/fan{index}", headers=game.headers("fan0")) if index else None
    client.post("/internal/follows/star", headers=game.headers("fan0"))
    ids = {a["achievement_id"] for a in client.get("/internal/profiles/star/achievements").json()["items"] if a["unlocked"]}
    assert "popular" in ids
    fan0 = {a["achievement_id"]: a for a in client.get("/internal/profiles/fan0/achievements").json()["items"]}
    assert fan0["social_butterfly"]["unlocked"] is True  # star + fan1..fan4


def test_feed_contains_followed_and_own(client, game: players):
    game.register("ada")
    game.register("bob")
    game.register("eve")
    client.post("/internal/follows/bob", headers=game.headers("ada"))
    game.finish("bob")
    game.finish("eve")
    feed = client.get("/internal/feed?limit=50", headers=game.headers("ada")).json()
    actors = {item["actor"]["nickname"] for item in feed["items"]}
    assert actors == {"ada", "bob"}
    kinds = {item["kind"] for item in feed["items"]}
    assert {"followed", "won_daily", "achievement_unlocked"} <= kinds
    page = client.get("/internal/feed?limit=2", headers=game.headers("ada")).json()
    assert len(page["items"]) == 2 and page["next_before"]
    rest = client.get(f"/internal/feed?limit=50&before={page['next_before']}", headers=game.headers("ada")).json()
    assert {i["activity_id"] for i in rest["items"]}.isdisjoint({i["activity_id"] for i in page["items"]})
    assert client.get("/internal/feed").status_code == 401


def test_verified_from_env_and_admin_toggle(client, game: players):
    game.register("Marco", "ES", "ES-MD")
    game.register("ada")
    marco = client.get("/internal/profiles/marco").json()
    assert marco["is_verified"] is True and any(m["medal_id"] == "verified" for m in marco["medals"])
    medals = [m["medal_id"] for m in marco["medals"]]
    assert medals[:3] == ["country_es", "region_es-md", "verified"]
    assert client.put("/internal/admin/profiles/ada/verified", json={"is_verified": True}).status_code == 403
    response = client.put("/internal/admin/profiles/ada/verified", json={"is_verified": True}, headers={"X-Admin-Token": "admin_secret"})
    assert response.json() == {"nickname": "ada", "is_verified": True}
    assert client.get("/internal/profiles/ada").json()["is_verified"] is True


def test_profile_patch_validation(client, game: players):
    game.register("ada", "FR")
    h = game.headers("ada")
    ok = client.patch("/internal/me/profile", json={"display_name": "  Ada   L. ", "bio": "Hi\x00 there", "accent_color": "teal",
                                                    "favorite_article": "Rembrandt"}, headers=h)
    assert ok.status_code == 200
    body = ok.json()
    assert body["display_name"] == "Ada L." and body["bio"] == "Hi there" and body["accent_color"] == "teal"
    assert body["accent_palette"][0]["name"] == "blue"
    assert client.patch("/internal/me/profile", json={"accent_color": "#ff00ff"}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"bio": "x" * 281}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"unknown": 1}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"country_code": "ES"}, headers=h).status_code == 422  # region needed
    assert client.patch("/internal/me/profile", json={"country_code": "XX"}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"country_code": "ES", "region_code": "ES-XX"}, headers=h).status_code == 422
    spain = client.patch("/internal/me/profile", json={"country_code": "es", "region_code": "es-ml"}, headers=h).json()
    assert spain["country"]["code"] == "ES" and spain["region"]["code"] == "ES-ML"
    assert client.patch("/internal/me/profile", json={"region_code": "ES-CE"}, headers=h).json()["region"]["name"] == "Ceuta"
    # leaving Spain drops the region automatically; sending a region for another country is rejected
    assert client.patch("/internal/me/profile", json={"country_code": "IT"}, headers=h).json()["region"] is None
    assert client.patch("/internal/me/profile", json={"country_code": "IT", "region_code": "ES-CE"}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"country_code": None}, headers=h).status_code == 422
    cleared = client.patch("/internal/me/profile", json={"bio": None, "display_name": ""}, headers=h).json()
    assert cleared["bio"] is None and cleared["display_name"] == "ada"


def test_showcase_medals(client, game: players):
    game.register("ada", "ES", "ES-CE")
    game.finish("ada")
    h = game.headers("ada")
    medals = {m["medal_id"] for m in client.get("/internal/me/profile", headers=h).json()["medals"]}
    assert {"country_es", "region_es-ce", "level", "achievement_first_win"} <= medals
    ok = client.patch("/internal/me/profile", json={"showcase_medals": ["region_es-ce", "achievement_first_win"]}, headers=h).json()
    assert [m["medal_id"] for m in ok["showcase_medals"]] == ["region_es-ce", "achievement_first_win"]
    assert client.patch("/internal/me/profile", json={"showcase_medals": ["verified"]}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"showcase_medals": ["level"] * 2}, headers=h).status_code == 422
    assert client.patch("/internal/me/profile", json={"showcase_medals": [f"m{i}" for i in range(7)]}, headers=h).status_code == 422


def test_me_profile_lazily_created_from_headers(client):
    headers = {"X-User-Id": "6f1c1d2e-1111-4a4a-9b9b-123456789abc", "X-User-Nickname": "fresh"}
    body = client.get("/internal/me/profile", headers=headers).json()
    assert body["nickname"] == "fresh" and body["level"] == 1 and body["is_self"] is True
    assert client.get("/internal/me/profile", headers={"X-User-Id": "nope"}).status_code == 400
    assert client.get("/internal/me/profile").status_code == 401


def test_profile_404_and_case_insensitive(client, game: players):
    game.register("Ada")
    assert client.get("/internal/profiles/ADA").json()["nickname"] == "Ada"
    assert client.get("/internal/profiles/missing").status_code == 404


def test_players_directory(client, game: players):
    game.register("alice", "ES", "ES-AN")
    game.register("alfred", "FR")
    game.register("bob", "ES", "ES-GA")
    game.finish("bob")
    listing = client.get("/internal/players").json()
    assert listing["total"] == 3 and listing["items"][0]["nickname"] == "bob"
    assert [p["nickname"] for p in client.get("/internal/players?query=AL").json()["items"]] == ["alfred", "alice"]
    assert {p["nickname"] for p in client.get("/internal/players?country_code=es").json()["items"]} == {"alice", "bob"}
    assert client.get("/internal/players?query=%25").json()["total"] == 0
    assert client.get("/internal/players?query=_").json()["total"] == 0
    page = client.get("/internal/players?page=2&page_size=2&sort=recent").json()
    assert len(page["items"]) == 1
    assert client.get("/internal/players?sort=bogus").status_code == 422
    assert client.get("/internal/players?page_size=500").status_code == 422


def test_leaderboards(client, game: players):
    game.register("ada")
    game.register("bob")
    start = date(2026, 11, 28)
    for offset in range(3):
        set_day(start + timedelta(days=offset))
        game.finish("ada")
    set_day(start + timedelta(days=2))
    game.finish("bob", mode="practice")
    streaks = client.get("/internal/leaderboards/streaks").json()
    assert streaks["items"][0]["player"]["nickname"] == "ada" and streaks["items"][0]["streak"] == 3
    set_day(start + timedelta(days=5))
    assert client.get("/internal/leaderboards/streaks").json()["items"] == []
    longest = client.get("/internal/leaderboards/streaks?order=longest").json()
    assert longest["items"][0]["streak"] == 3
    xp = client.get("/internal/leaderboards/xp").json()["items"]
    assert [row["player"]["nickname"] for row in xp] == ["ada", "bob"] and xp[0]["rank"] == 1
    wins = client.get("/internal/leaderboards/wins").json()["items"]
    assert wins[0]["value"] == 3 and wins[1]["value"] == 1
    assert client.get("/internal/players?sort=streak").json()["items"][0]["current_daily_streak"] == 0


def test_attempts_hide_todays_daily_route(client, game: players):
    game.register("ada")
    set_day(date(2026, 12, 1))
    game.finish("ada")
    set_day(date(2026, 12, 2))
    game.finish("ada")
    game.finish("ada", mode="practice")
    items = client.get("/internal/profiles/ada/attempts").json()["items"]
    today_daily = next(i for i in items if i["mode"] == "daily" and i["utc_date"] == "2026-12-02")
    yesterday = next(i for i in items if i["utc_date"] == "2026-12-01")
    practice = next(i for i in items if i["mode"] == "practice")
    assert today_daily["route_titles"] is None and today_daily["route_hidden"] is True
    assert yesterday["route_titles"] and practice["route_titles"]
    set_day(date(2026, 12, 3))
    items = client.get("/internal/profiles/ada/attempts?mode=daily").json()["items"]
    assert all(i["route_titles"] for i in items)


def test_geo_lists(client):
    countries = client.get("/internal/geo/countries").json()["items"]
    assert len(countries) == 249
    spain = next(c for c in countries if c["code"] == "ES")
    assert spain == {"code": "ES", "name_en": "Spain", "name_es": "España", "flag_url": "/flags/countries/4x3/es.svg", "has_regions": True}
    regions = client.get("/internal/geo/regions?country_code=es").json()
    assert regions["required"] is True and len(regions["items"]) == 19
    assert {r["code"] for r in regions["items"]} >= {"ES-CE", "ES-ML", "ES-CT", "ES-PV"}
    assert regions["items"][0]["flag_url"] == "/flags/regions/es/es-an.svg"
    assert client.get("/internal/geo/regions?country_code=FR").json() == {"country_code": "FR", "required": False, "items": []}
    assert client.get("/internal/geo/regions?country_code=ZZ").status_code == 422


def test_medal_catalog(client):
    body = client.get("/internal/medals/catalog").json()
    ids = {m["medal_id"] for m in body["medals"]}
    assert {"verified", "level", "flame_3", "flame_100", "achievement_first_win"} <= ids
    assert body["derived"]["country"]["icon_url"] == "/flags/countries/4x3/{code}.svg"


def test_internal_token_enforced(monkeypatch, client):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "internal_api_token", "s3cret")
    assert client.get("/internal/geo/countries").status_code == 401
    assert client.get("/internal/geo/countries", headers={"X-Internal-Token": "wrong"}).status_code == 401
    assert client.get("/internal/geo/countries", headers={"X-Internal-Token": "s3cret"}).status_code == 200
    assert client.get("/internal/health").status_code == 200


def test_concurrent_double_follow_is_not_a_500(client, game: players, monkeypatch):
    """Two follow requests racing past the existence check: the loser hits the primary key and answers created=False."""
    from sqlalchemy.orm import Session

    from app.models import follow

    game.register("ada")
    game.register("bob")
    a = game.headers("ada")
    assert client.post("/internal/follows/bob", headers=a).json()["created"] is True
    original_get = Session.get
    state = {"hidden": False}

    def racing_get(self, entity, ident, *args, **kwargs):  # noqa: ANN001, ANN202
        if entity is follow and not state["hidden"]:
            state["hidden"] = True  # the existence check does not see the row the "other request" just committed
            return None
        return original_get(self, entity, ident, *args, **kwargs)

    monkeypatch.setattr(Session, "get", racing_get)
    response = client.post("/internal/follows/bob", headers=a)
    assert response.status_code == 200
    assert response.json()["created"] is False
    monkeypatch.undo()
    feed = client.get("/internal/feed?limit=50", headers=a).json()
    assert sum(1 for item in feed["items"] if item["kind"] == "followed") == 1
    assert client.get("/internal/profiles/bob").json()["followers_count"] == 1


def test_unknown_route_uses_uniform_error_shape(client):
    response = client.get("/internal/no_such_route")
    assert response.status_code == 404
    assert response.json() == {"status_code": 404, "error": "not_found", "message": "Not Found"}


def test_stale_session_cannot_steal_a_nickname(client, game: players):
    """A token for a deleted account (same nickname, other user_id) must not evict the real owner."""
    owner_id = game.register("marco", country_code="ES", region_code="ES-CE")
    ghost = {"X-User-Id": str(uuid.uuid4()), "X-User-Nickname": "marco"}
    assert client.get("/internal/me/profile", headers=ghost).status_code == 200
    profile_body = client.get("/internal/profiles/marco").json()
    assert profile_body["user_id"] == owner_id
    # the real event for a re-registered nickname is still authoritative
    new_id = game.register("marco")
    assert client.get("/internal/profiles/marco").json()["user_id"] == new_id
