from datetime import date

import pytest
from sqlalchemy import delete

from app.challenge.challenge_generator import challenge_generator, no_challenge_error
from app.db import session_scope
from app.importer.candidate_store import persist_and_activate
from app.models import generated_challenge_model, verified_pair_model
from app.challenge.themes import in_theme, theme_ids
from app.importer.candidate_importer import read_pool_file
from app.seed.seed_loader import candidate_pool_path, ensure_verified_pairs, load_verified_pairs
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
        assert session.get(verified_pair_model, ("general", first.start_title, first.target_title)) is not None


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
    per_theme: dict[str, int] = {}
    for pair in pairs:
        theme = pair.get("theme", "general")
        assert theme in theme_ids
        per_theme[theme] = per_theme.get(theme, 0) + 1
        assert pair["path"][0] == pair["start_title"] and pair["path"][-1] == pair["target_title"]
        assert pair["hops"] == len(pair["path"]) - 1
        assert 2 <= pair["hops"] <= 6
        assert len(set(pair["path"])) == len(pair["path"])
        seen.add((theme, pair["start_title"], pair["target_title"]))
    assert len(seen) == len(pairs)
    assert per_theme.get("general", 0) >= 30
    for theme in theme_ids[1:]:
        assert per_theme.get(theme, 0) >= 6, f"{theme} has {per_theme.get(theme, 0)} verified pairs"


def test_committed_themed_pairs_come_from_the_theme_pool():
    _hash, candidates = read_pool_file(candidate_pool_path)
    category_of = {row["enwiki_title"]: row["category"] for row in candidates}
    for pair in load_verified_pairs():
        theme = pair.get("theme", "general")
        if theme == "general":
            continue
        for title in (pair["start_title"], pair["target_title"]):
            assert title in category_of and in_theme(theme, category_of[title]), (theme, title)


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


themed_pool = [
    *pool,
    {"qid": "Q8093", "enwiki_title": "Nintendo", "label_en": "Nintendo", "description_en": "company", "sitelinks": 120,
     "category": "video_game_company"},
    {"qid": "Q19610114", "enwiki_title": "Nintendo Switch", "label_en": "Nintendo Switch", "description_en": "console",
     "sitelinks": 90, "category": "video_game_console"},
]


@pytest.fixture
def themed_generator(articles, race_world):
    persist_and_activate(themed_pool, "seed", "test", min_candidates=2)
    return challenge_generator(articles, timeout_s=10, request_budget_size=40, max_pair_attempts=6)


def test_theme_pools_only_hold_their_categories(themed_generator):
    _hash, general = themed_generator.load_pool("general")
    _hash, games = themed_generator.load_pool("video_games")
    _hash, history = themed_generator.load_pool("history_geography")
    assert {item.title for item in general} == {"Minecraft", "Japan", "Nintendo", "Nintendo Switch"}
    assert {item.title for item in games} == {"Minecraft", "Nintendo", "Nintendo Switch"}
    assert {item.title for item in history} == {"Japan"}
    with pytest.raises(ValueError):
        themed_generator.generate("2026-12-02", 2, 4, day, "cooking")


def test_themed_daily_draws_start_and_target_from_the_theme(themed_generator, race_world):
    race_world.add_simple("Nintendo", 204, ["Japan", "Kyoto", "Nintendo Switch"], "Japanese video game company")
    result = themed_generator.generate("2026-12-02", 2, 4, day, "video_games")
    games = {"Minecraft", "Nintendo", "Nintendo Switch"}
    if result.source == "wikidata":
        assert {result.start_title, result.target_title} <= games
        with session_scope() as session:
            row = session.get(verified_pair_model, ("video_games", result.start_title, result.target_title))
            assert row is not None and row.theme == "video_games"
    assert result.theme == "video_games"


def test_themed_and_general_dailies_are_cached_separately(themed_generator):
    general_key = themed_generator.cache_key("2026-12-02", 2, 4)
    assert general_key == themed_generator.cache_key("2026-12-02", 2, 4, "general")
    assert general_key != themed_generator.cache_key("2026-12-02", 2, 4, "video_games")


def test_fallback_picks_the_themes_verified_pairs(themed_generator, race_world):
    from app.db import upsert

    with session_scope() as session:
        upsert(session, verified_pair_model, [
            {"theme": "video_games", "start_title": "Minecraft", "target_title": "Nintendo",
             "path": ["Minecraft", "Nintendo Switch", "Nintendo"], "hops": 2},
            {"theme": "general", "start_title": "France", "target_title": "Pinniped", "path": ["France", "Denmark", "Pinniped"],
             "hops": 2},
        ], ["theme", "start_title", "target_title"])
    race_world.down = True
    # practice seeds: a daily-seed fallback would mark its pair as a live daily (see the daily_date tests)
    for seed in ("practice_xyz", "offline-seed", "practice_abc"):
        result = themed_generator.generate(seed, 2, 4, day, "video_games")
        assert (result.source, result.start_title, result.theme) == ("seed", "Minecraft", "video_games")
    # a theme without any verified pair borrows the general ones instead of failing
    assert themed_generator.generate("2026-12-03", 2, 4, day, "pop_culture").start_title == "France"


def test_allow_live_false_never_touches_wikipedia(themed_generator, race_world):
    ensure_verified_pairs()
    calls = race_world.api_calls
    result = themed_generator.generate("2026-12-05", 2, 4, day, "general", allow_live=False)
    assert result.source == "seed" and race_world.api_calls == calls


# ---------------------------------------------------------------- daily routes never leak into practice/arena (B1/B4)


def freeze_today(monkeypatch, value: date) -> None:
    import app.challenge.challenge_generator as generator_module

    monkeypatch.setattr(generator_module, "today_utc", lambda: value)


def add_pairs(rows):
    from app.db import upsert

    with session_scope() as session:
        upsert(session, verified_pair_model, rows, ["theme", "start_title", "target_title"])


def pair_row(start, target, theme="general"):
    return {"theme": theme, "start_title": start, "target_title": target, "path": [start, "Bridge", target], "hops": 2}


def daily_date_of(start, target, theme="general"):
    with session_scope() as session:
        return session.get(verified_pair_model, (theme, start, target)).daily_date


def test_live_daily_is_marked_and_never_picked_for_practice(themed_generator, race_world, monkeypatch):
    freeze_today(monkeypatch, day)
    race_world.add_simple("Japan", 207, ["Tokyo", "Kyoto", "Asia", "Nintendo"], "island country in East Asia")
    race_world.add_simple("Nintendo", 204, ["Japan", "Kyoto", "Minecraft"], "Japanese video game company")
    daily = themed_generator.generate("2026-12-02", 2, 4, day)
    assert daily.source == "wikidata"
    assert daily_date_of(daily.start_title, daily.target_title) == day
    add_pairs([pair_row("France", "Pinniped")])
    race_world.down = True
    practice = {themed_generator.generate(f"practice_{index}", 2, 4, day).start_title for index in range(25)}
    assert practice == {"France"}
    # tomorrow the pair is an ordinary verified pair again
    freeze_today(monkeypatch, date(2026, 12, 3))
    later = {themed_generator.generate(f"practice_late_{index}", 2, 4, day).start_title for index in range(40)}
    assert daily.start_title in later


def test_practice_live_result_does_not_clear_a_daily_marker(themed_generator):
    from app.challenge.challenge_generator import generated_challenge

    add_pairs([pair_row("Minecraft", "Japan")])
    themed_generator._mark_daily(generated_challenge("Minecraft", "Japan", 2, ["Minecraft", "Bridge", "Japan"], "wikidata"),
                                 date(2026, 12, 3))
    themed_generator._store("practice_key", "practice_1",
                            generated_challenge("Minecraft", "Japan", 2, ["Minecraft", "Nintendo Switch", "Japan"], "wikidata"))
    assert daily_date_of("Minecraft", "Japan") == date(2026, 12, 3)


def test_daily_fallback_is_not_cached_but_marked(themed_generator, race_world, monkeypatch):
    freeze_today(monkeypatch, day)
    add_pairs([pair_row("France", "Pinniped"), pair_row("Sweden", "Oslo")])
    race_world.down = True
    first = themed_generator.generate("2026-12-03", 2, 4, day)
    assert first.source == "seed"
    with session_scope() as session:
        assert session.get(generated_challenge_model, themed_generator.cache_key("2026-12-03", 2, 4)) is None
    assert daily_date_of(first.start_title, first.target_title) == date(2026, 12, 3)
    # practice no longer offers it
    other = ({"France", "Sweden"} - {first.start_title}).pop()
    assert {themed_generator.generate(f"practice_{index}", 2, 4, day).start_title for index in range(20)} == {other}


def test_legacy_cached_daily_fallback_is_ignored_and_replaced_by_live(themed_generator, race_world, monkeypatch):
    freeze_today(monkeypatch, day)
    race_world.add_simple("Japan", 207, ["Tokyo", "Kyoto", "Asia", "Nintendo"], "island country in East Asia")
    race_world.add_simple("Nintendo", 204, ["Japan", "Kyoto", "Minecraft"], "Japanese video game company")
    key = themed_generator.cache_key("2026-12-02", 2, 4)
    with session_scope() as session:
        session.add(generated_challenge_model(cache_key=key, seed="2026-12-02", start_title="France", target_title="Pinniped",
                                              shortest_path=["France", "Denmark", "Pinniped"], shortest_hops=2, source="seed"))
    live = themed_generator.generate("2026-12-02", 2, 4, day)
    assert live.source == "wikidata"
    with session_scope() as session:
        assert session.get(generated_challenge_model, key).source == "wikidata"


def test_first_stored_daily_wins_over_a_late_live_result(themed_generator):
    from app.challenge.challenge_generator import generated_challenge

    key = themed_generator.cache_key("2026-12-02", 2, 4)
    first = themed_generator._store(key, "2026-12-02",
                                    generated_challenge("Minecraft", "Japan", 2, ["Minecraft", "Nintendo Switch", "Japan"], "wikidata"))
    late = themed_generator._store(key, "2026-12-02",
                                   generated_challenge("Japan", "Minecraft", 2, ["Japan", "Nintendo", "Minecraft"], "wikidata"))
    assert (late.start_title, late.target_title) == (first.start_title, first.target_title) == ("Minecraft", "Japan")
    with session_scope() as session:
        assert session.get(generated_challenge_model, key).start_title == "Minecraft"


def test_backfill_marks_existing_daily_pairs(database):
    from app.models import backfill_daily_dates

    add_pairs([pair_row("Pac-Man", "Rembrandt"), pair_row("Final Fantasy", "Yoshi", "video_games"), pair_row("France", "Pinniped")])
    with session_scope() as session:
        for cache_key, seed, start, target in [
            ("k1", "2026-12-02", "Pac-Man", "Rembrandt"),
            ("k2", "2026-12-02", "Final Fantasy", "Yoshi"),
            ("k3", "practice_abc", "France", "Pinniped"),
            ("k4", "2026-11-30", "Pac-Man", "Rembrandt"),
        ]:
            session.add(generated_challenge_model(cache_key=cache_key, seed=seed, start_title=start, target_title=target,
                                                  shortest_path=[start, target], shortest_hops=2, source="wikidata"))
    assert backfill_daily_dates(database) == 2
    assert daily_date_of("Pac-Man", "Rembrandt") == date(2026, 12, 2)
    assert daily_date_of("Final Fantasy", "Yoshi", "video_games") == date(2026, 12, 2)
    assert daily_date_of("France", "Pinniped") is None
    assert backfill_daily_dates(database) == 0  # idempotent


def test_is_daily_seed_rejects_impossible_dates():
    from app.challenge.challenge_generator import is_daily_seed

    assert not is_daily_seed("2026-13-45")
