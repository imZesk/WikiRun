from datetime import date

import pytest
from sqlalchemy import delete

from app.challenge.challenge_generator import challenge_generator, no_challenge_error
from app.db import session_scope
from app.importer.candidate_store import persist_and_activate
from app.models import generated_challenge_model, verified_pair_model
from app.seed.seed_loader import ensure_verified_pairs, load_verified_pairs
from app.wiki.wikipedia_client import request_budget

day = date(2026, 12, 2)

pool = [
    {"qid": "Q49740", "enwiki_title": "Minecraft", "label_en": "Minecraft", "description_en": "game", "sitelinks": 90, "category": "video_game"},
    {"qid": "Q17", "enwiki_title": "Japan", "label_en": "Japan", "description_en": "country", "sitelinks": 300, "category": "country"},
]


@pytest.fixture
def generator(articles, race_world):
    persist_and_activate(pool, "seed", "test", min_candidates=2)
    return challenge_generator(articles, timeout_s=10, request_budget_size=40, max_pair_attempts=4)


def generous_budget():
    import time

    return request_budget(100, time.monotonic() + 30)


def test_verify_pair_finds_render_checked_path(generator):
    path = generator.verify_pair("Minecraft", "Japan", 2, 4, generous_budget(), day)
    assert path == ["Minecraft", "Nintendo Switch", "Japan"]


def test_too_close_pairs_are_rejected(generator):
    assert generator.verify_pair("Nintendo Switch", "Japan", 2, 4, generous_budget(), day) is None


def test_render_check_rejects_links_missing_from_html(generator, race_world):
    # prop=links / backlinks claim Nintendo Switch -> Japan, but the rendered article does not contain that link
    race_world.add_simple("Nintendo Switch", 303, ["Nintendo", "Japan"], html_links=["Nintendo"])
    path = generator.verify_pair("Minecraft", "Japan", 2, 4, generous_budget(), day)
    assert path != ["Minecraft", "Nintendo Switch", "Japan"]
    assert path is None or path[0] == "Minecraft" and path[-1] == "Japan" and len(path) >= 3


def test_render_check_resolves_redirect_steps(generator, race_world):
    path = generator.render_check(["Minecraft", "UK", "Europe"], "Europe", [], generous_budget(), day)
    assert path == ["Minecraft", "United Kingdom", "Europe"]


def test_generate_is_deterministic_and_cached(generator, race_world):
    # make both orientations of the pair solvable: Japan -> Nintendo -> Minecraft
    race_world.add_simple("Japan", 207, ["Tokyo", "Kyoto", "Asia", "Nintendo"], "island country in East Asia")
    race_world.add_simple("Nintendo", 204, ["Japan", "Kyoto", "Minecraft"], "Japanese video game company")
    first = generator.generate("2026-12-02", 2, 4, day)
    assert first.source == "wikidata"
    assert {first.start_title, first.target_title} == {"Minecraft", "Japan"}
    assert first.shortest_path[0] == first.start_title and first.shortest_path[-1] == first.target_title
    assert first.shortest_hops == len(first.shortest_path) - 1
    calls = race_world.api_calls
    assert generator.generate("2026-12-02", 2, 4, day) == first
    assert race_world.api_calls == calls  # cached
    with session_scope() as session:  # recomputing from scratch gives the same answer
        session.execute(delete(generated_challenge_model))
    assert generator.generate("2026-12-02", 2, 4, day) == first
    with session_scope() as session:
        assert session.get(verified_pair_model, (first.start_title, first.target_title)) is not None


def test_fallback_when_wikipedia_is_down(generator, race_world):
    ensure_verified_pairs()
    race_world.down = True
    first = generator.generate("offline-seed", 2, 4, day)
    assert first.source == "seed"
    assert 2 <= first.shortest_hops <= 4
    with session_scope() as session:
        session.execute(delete(generated_challenge_model))
    assert generator.generate("offline-seed", 2, 4, day) == first


def test_no_pair_at_all(articles, race_world):
    race_world.down = True
    generator = challenge_generator(articles, timeout_s=2, request_budget_size=5, max_pair_attempts=1)
    with pytest.raises(no_challenge_error):
        generator.generate("seed", 2, 4, day)


def test_committed_seed_pairs_are_well_formed():
    pairs = load_verified_pairs()
    assert len(pairs) >= 30
    seen = set()
    for pair in pairs:
        assert pair["path"][0] == pair["start_title"] and pair["path"][-1] == pair["target_title"]
        assert pair["hops"] == len(pair["path"]) - 1
        assert 2 <= pair["hops"] <= 4
        assert len(set(pair["path"])) == len(pair["path"])
        seen.add((pair["start_title"], pair["target_title"]))
    assert len(seen) == len(pairs)


def test_three_hop_pairs_use_the_bidirectional_bfs(generator):
    path = generator.verify_pair("Minecraft", "Washington, D.C.", 2, 4, generous_budget(), day)
    assert path == ["Minecraft", "Microsoft", "United States", "Washington, D.C."]
    assert generator.verify_pair("Minecraft", "Washington, D.C.", 2, 2, generous_budget(), day) is None


def test_practice_seed_uses_verified_pairs_without_wikipedia(generator, race_world):
    ensure_verified_pairs()
    calls_before = race_world.calls if hasattr(race_world, "calls") else None
    result = generator.generate("practice_0b6c1f2e", 2, 4, day)
    assert result.source == "seed"
    if calls_before is not None:
        assert race_world.calls == calls_before


def test_is_daily_seed():
    from app.challenge.challenge_generator import is_daily_seed

    assert is_daily_seed("2026-12-02")
    assert not is_daily_seed("practice_2026-12-02")
    assert not is_daily_seed("offline-seed")
