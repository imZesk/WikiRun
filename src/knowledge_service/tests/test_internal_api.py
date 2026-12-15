import pytest
from fastapi.testclient import TestClient

from app.hints.hint_service import hint_service
from app.importer.candidate_store import persist_and_activate
from app.main import create_app
from app.seed.seed_loader import ensure_verified_pairs
from tests.conftest import wiki_link


@pytest.fixture
def api(race_world, client):
    app = create_app(
        database_url="sqlite://", seed_enabled=False, scheduler_enabled=False, hints=hint_service("", "deepseek-flash"), wiki=client
    )
    with TestClient(app) as test_client:
        persist_and_activate(
            [
                {"qid": "Q49740", "enwiki_title": "Minecraft", "label_en": "Minecraft", "sitelinks": 90, "category": "video_game"},
                {"qid": "Q17", "enwiki_title": "Japan", "label_en": "Japan", "sitelinks": 300, "category": "country"},
            ],
            "seed", "test", 2,
        )
        yield test_client


def test_health(api):
    body = api.get("/internal/health").json()
    assert body == {"status": "ok", "candidate_count": 2, "cached_articles": 0, "wikipedia_reachable": False}


def test_article_endpoint(api):
    response = api.get("/internal/articles/Minecraft", params={"utc_date": "2026-12-02"})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Minecraft" and body["display_title"] == "Minecraft"
    assert body["revision_id"] == 101
    assert body["link_count"] == 5
    assert 'class="wr_link"' in body["html"] and "<link" not in body["html"]
    assert body["source_url"] == "https://en.wikipedia.org/w/index.php?title=Minecraft&oldid=101"
    assert body["license"] == "CC BY-SA 4.0"
    assert body["license_url"].startswith("https://creativecommons.org/licenses/by-sa/4.0")
    assert api.get("/internal/health").json()["cached_articles"] == 1
    assert api.get("/internal/health").json()["wikipedia_reachable"] is True


def test_article_with_underscores_and_redirect(api):
    assert api.get("/internal/articles/Nintendo_Switch").json()["title"] == "Nintendo Switch"
    assert api.get("/internal/articles/UK").json()["title"] == "United Kingdom"


def test_title_with_slash(api, race_world):
    race_world.add_simple("AC/DC", 500, ["Australia"], "Australian rock band")
    assert api.get("/internal/articles/AC/DC").json()["title"] == "AC/DC"
    assert api.get("/internal/articles/AC%2FDC/summary").json()["description"] == "Australian rock band"


def test_errors_have_uniform_shape(api, race_world):
    missing = api.get("/internal/articles/Nope_nope")
    assert missing.status_code == 404
    assert missing.json()["error"] == "not_found" and set(missing.json()) == {"status_code", "error", "message"}
    race_world.down = True
    outage = api.get("/internal/articles/Japan")
    assert outage.status_code == 503 and outage.json()["error"] == "service_unavailable"
    invalid = api.post("/internal/validate_link", json={"from_title": "", "to_title": "x"})
    assert invalid.status_code == 422 and invalid.json()["error"] == "validation_error"
    bad_date = api.get("/internal/articles/Japan", params={"utc_date": "yesterday"})
    assert bad_date.status_code == 422


def test_summary(api):
    body = api.get("/internal/articles/Japan/summary").json()
    assert body == {
        "title": "Japan",
        "display_title": "Japan",
        "description": "island country in East Asia",
        "extract": "Japan is a test article.",
        "thumbnail_url": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Japan.png/320px-x.png",
    }


def test_validate_link(api):
    ok = api.post("/internal/validate_link", json={"from_title": "Minecraft", "to_title": "UK", "utc_date": "2026-12-02"})
    assert ok.json() == {"valid": True, "reason": None, "canonical_title": "United Kingdom", "display_title": "United Kingdom"}
    bad = api.post("/internal/validate_link", json={"from_title": "Minecraft", "to_title": "Japan", "utc_date": "2026-12-02"})
    assert bad.json()["valid"] is False and bad.json()["reason"] == "link_not_in_article"


def test_generate_challenge(api):
    body = api.post("/internal/generate_challenge", json={"seed": "2026-12-02", "min_hops": 2, "max_hops": 4}).json()
    assert body["source"] in ("wikidata", "seed")
    assert body["shortest_path"][0] == body["start_title"] and body["shortest_path"][-1] == body["target_title"]
    assert body["shortest_hops"] == len(body["shortest_path"]) - 1
    again = api.post("/internal/generate_challenge", json={"seed": "2026-12-02", "min_hops": 2, "max_hops": 4}).json()
    assert again == body
    assert api.post("/internal/generate_challenge", json={"seed": "x", "min_hops": 4, "max_hops": 2}).status_code == 422


def test_generate_challenge_accepts_a_theme(api, race_world):
    ensure_verified_pairs()
    race_world.down = True
    body = api.post("/internal/generate_challenge", json={"seed": "2026-12-02", "theme": "video_games"}).json()
    assert body["theme"] == "video_games" and body["source"] == "seed"
    fast = api.post("/internal/generate_challenge", json={"seed": "2026-12-09", "theme": "pop_culture", "allow_live": False}).json()
    assert fast["theme"] == "pop_culture" and fast["source"] == "seed"
    bad = api.post("/internal/generate_challenge", json={"seed": "2026-12-02", "theme": "cooking"})
    assert bad.status_code == 422


def test_themes_endpoint(api):
    ensure_verified_pairs()
    items = api.get("/internal/themes").json()["items"]
    assert [item["theme"] for item in items] == ["general", "video_games", "pop_culture", "science_nature", "history_geography"]
    by_theme = {item["theme"]: item for item in items}
    assert by_theme["general"]["candidate_count"] == 2 and by_theme["video_games"]["candidate_count"] == 1
    assert by_theme["general"]["label"] == "General" and by_theme["general"]["verified_pair_count"] >= 30


def test_generate_challenge_offline_uses_seed_pairs(api, race_world):
    ensure_verified_pairs()
    race_world.down = True
    body = api.post("/internal/generate_challenge", json={"seed": "offline", "min_hops": 2, "max_hops": 4}).json()
    assert body["source"] == "seed"


def test_hint(api, race_world):
    race_world.add_simple("Minecraft", 101, ["Sweden"], extra_html="<h2>Platforms</h2><p>" + wiki_link("Nintendo Switch") + "</p>")
    body = api.post(
        "/internal/hint", json={"current_title": "Minecraft", "target_title": "Japan", "route_titles": ["Minecraft"]}
    ).json()
    assert body["source"] == "heuristic"
    assert "Platforms" in body["hint_text"] and "Nintendo Switch" not in body["hint_text"]
