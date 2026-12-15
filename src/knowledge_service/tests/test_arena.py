import asyncio
import random
from datetime import date, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.arena.arena_service import (
    arena_error,
    arena_service,
    bot_context,
    bot_mover,
    parse_bot_answer,
)
from app.db import session_scope, upsert
from app.hints.hint_service import hint_service
from app.main import create_app
from app.models import arena_backlinks_model, verified_pair_model

day = date(2026, 12, 2)


def run(coro):
    return asyncio.run(coro)


class fake_llm:
    """Stands in for httpx.AsyncClient pointed at the DeepSeek API (never the real API in tests)."""

    def __init__(self, behaviour):
        self.behaviour = behaviour
        self.calls = []

    async def post(self, url, json):
        self.calls.append({"url": url, **json})
        return await self.behaviour()


def answer(text):
    async def behaviour():
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        body = {"choices": [{"message": {"role": "assistant", "content": text}, "finish_reason": "stop"}]}
        return httpx.Response(200, json=body, request=request)

    return behaviour


def failing(status):
    async def behaviour():
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        response = httpx.Response(status, json={"error": "x"}, request=request)
        response.raise_for_status()

    return behaviour


def slow():
    async def behaviour():
        await asyncio.sleep(5)

    return behaviour


class always(random.Random):
    """random() always returns `value` (controls the detour roll)."""

    def __init__(self, value):
        super().__init__(1)
        self.value = value

    def random(self):
        return self.value


@pytest.fixture
def arena(articles, race_world):
    return arena_service(articles)


def add_pairs(rows):
    with session_scope() as session:
        upsert(session, verified_pair_model, rows, ["theme", "start_title", "target_title"])


# ---------------------------------------------------------------- pairs


def test_pick_pair_any_theme_and_theme(arena):
    add_pairs([
        {"theme": "general", "start_title": "Minecraft", "target_title": "Japan", "path": ["Minecraft", "Nintendo Switch", "Japan"], "hops": 2},
        {"theme": "video_games", "start_title": "Mojang Studios", "target_title": "Japan",
         "path": ["Mojang Studios", "Microsoft", "United States", "Japan"], "hops": 3},
        {"theme": "general", "start_title": "Sweden", "target_title": "Oslo", "path": ["Sweden", "Oslo"], "hops": 1},
    ])
    themed = arena.pick_pair("video_games", random.Random(3))
    assert (themed.start_title, themed.theme, themed.shortest_hops) == ("Mojang Studios", "video_games", 3)
    picks = {arena.pick_pair(None, random.Random(seed)).start_title for seed in range(30)}
    assert picks == {"Minecraft", "Mojang Studios"}  # 1-hop pairs are never used
    # a theme without pairs falls back to general
    assert arena.pick_pair("pop_culture", random.Random(1)).theme == "general"
    with pytest.raises(ValueError):
        arena.pick_pair("nope")


def test_pick_pair_without_pairs(arena):
    with pytest.raises(arena_error):
        arena.pick_pair(None)


# ---------------------------------------------------------------- backlinks + proximity


def test_proximity_levels(arena, race_world):
    assert arena.proximity("Japan", "Japan", day) == "arrived"
    assert arena.proximity("Nintendo Switch", "Japan", day) == "one_click"
    assert arena.proximity("Minecraft", "Japan", day) == "two_clicks"  # Nintendo Switch links to Japan
    assert arena.proximity("Stockholm", "Japan", day) == "far"
    assert arena.proximity("Nintendo", "Nippon", day) == "one_click"  # redirect of the target


def test_backlinks_cached_per_revision(arena, race_world):
    arena.proximity("Minecraft", "Japan", day)
    calls = sum(1 for r in race_world.requests if r.url.params.get("list") == "backlinks")
    assert calls == 1
    with session_scope() as session:
        row = session.get(arena_backlinks_model, ("en", "Japan", 107))
        assert "Nintendo Switch" in row.backlinks and "Nippon" in row.aliases
    # a fresh service (no memory cache) reads knowledge_db, not Wikipedia
    again = arena_service(arena.articles)
    again.proximity("Stockholm", "Japan", day)
    assert sum(1 for r in race_world.requests if r.url.params.get("list") == "backlinks") == 1


def test_backlinks_outage_uses_older_revision(arena, race_world):
    with session_scope() as session:
        upsert(session, arena_backlinks_model, [
            {"lang": "en", "target_title": "Japan", "target_revision": 50, "backlinks": ["Sweden"], "aliases": []}
        ], ["lang", "target_title", "target_revision"])
    arena.articles.get_article("Japan", day)
    arena.articles.get_article("Stockholm", day)
    race_world.down = True
    assert arena.proximity("Stockholm", "Japan", day) == "two_clicks"  # Stockholm -> Sweden, a backlink in the old row
    assert arena.prune(keep=1) == 0  # only one row per target so far


def test_prune_keeps_newest(arena):
    with session_scope() as session:
        upsert(session, arena_backlinks_model, [
            {"lang": "en", "target_title": "Japan", "target_revision": rev, "backlinks": [], "aliases": []} for rev in (1, 2, 3, 4)
        ], ["lang", "target_title", "target_revision"])
    assert arena.prune(keep=3) == 1
    with session_scope() as session:
        assert session.get(arena_backlinks_model, ("en", "Japan", 1)) is None


# ---------------------------------------------------------------- bot


def test_bot_context_shortlist(arena):
    context = arena.bot_context("Minecraft", "Japan", None, ["Minecraft", "Sweden"], day)
    assert context.direct is None
    assert "Sweden" not in context.links and "Minecraft" not in context.links
    assert context.shortlist[0] == "Nintendo Switch"  # backlinks of the target first
    assert context.bridges == {"Nintendo Switch"}
    assert context.target_description == "island country in East Asia"


def test_bot_takes_direct_link_without_llm(arena):
    llm = fake_llm(answer('{"choice": "Nintendo", "reason": "x"}'))
    mover = bot_mover(arena, "", "deepseek-flash", client=llm, rng=always(0.0))
    context = arena.bot_context("Nintendo Switch", "Japan", None, [], day)
    result = run(mover.move(context, 0.1))
    assert (result.choice, result.source) == ("Japan", "direct")
    assert llm.calls == []


def test_bot_uses_llm_choice(arena):
    llm = fake_llm(answer('{"choice": "nintendo switch", "reason": "Consoles lead to Japanese companies"}'))
    mover = bot_mover(arena, "", "deepseek-flash", client=llm, rng=always(0.99))
    context = arena.bot_context("Minecraft", "Japan", None, ["Minecraft"], day)
    result = run(mover.move(context, 0.9))
    assert (result.choice, result.source) == ("Nintendo Switch", "llm")
    assert result.reason == "Consoles lead to Japanese companies"
    call = llm.calls[0]
    assert call["model"] == "deepseek-flash" and call["max_tokens"] >= 1024
    assert "Nintendo Switch" in call["messages"][1]["content"]


@pytest.mark.parametrize(
    "behaviour",
    [answer('{"choice": "Minecraft", "reason": "visited"}'), answer("not json"), answer('{"choice": "Atlantis"}'),
     failing(500), failing(401)],
)
def test_bot_falls_back_to_backlink(arena, behaviour):
    mover = bot_mover(arena, "", "deepseek-flash", client=fake_llm(behaviour), rng=always(0.99))
    context = arena.bot_context("Minecraft", "Japan", None, ["Minecraft"], day)
    result = run(mover.move(context, 0.9))
    assert (result.choice, result.source) == ("Nintendo Switch", "fallback")


def test_bot_timeout_falls_back(arena):
    mover = bot_mover(arena, "", "deepseek-flash", timeout_s=0.05, client=fake_llm(slow()), rng=always(0.99))
    context = arena.bot_context("Minecraft", "Japan", None, [], day)
    assert run(mover.move(context, 0.9)).source == "fallback"


def test_bot_without_key_and_without_bridges(arena):
    mover = bot_mover(arena, "", "deepseek-flash", rng=always(0.99))
    assert mover.llm_enabled is False
    context = arena.bot_context("Stockholm", "Japan", None, [], day)
    result = run(mover.move(context, 0.9))
    assert result.choice == "Sweden" and result.source == "fallback"


def test_bot_detour_for_low_skill(arena):
    llm = fake_llm(answer('{"choice": "Nintendo Switch", "reason": "x"}'))
    mover = bot_mover(arena, "", "deepseek-flash", client=llm, rng=always(0.1))  # 0.1 < (1 - 0.2) * 0.35
    context = arena.bot_context("Minecraft", "Japan", None, [], day)
    result = run(mover.move(context, 0.2))
    assert result.reason == "Took a detour" and result.source == "fallback" and llm.calls == []
    # high skill: 0.1 >= (1 - 0.9) * 0.35, no detour
    assert run(mover.move(context, 0.9)).source == "llm"


def test_bot_dead_end(arena):
    mover = bot_mover(arena, "", "deepseek-flash", rng=always(0.99))
    context = arena.bot_context("Stockholm", "Japan", None, ["Sweden"], day)
    with pytest.raises(arena_error):
        run(mover.move(context, 0.9))


def test_parse_bot_answer_trims_reason():
    context = bot_context("A", "T", None, ["B", "C"], ["B", "C"], set(), None, [])
    long_reason = " ".join(["word"] * 30)
    choice, reason = parse_bot_answer('```json\n{"choice": "c", "reason": "' + long_reason + '"}\n```', context)
    assert choice == "C" and len(reason.split()) == 20
    assert parse_bot_answer("[]", context) is None


# ---------------------------------------------------------------- HTTP


@pytest.fixture
def api(race_world, client):
    mover_rng = always(0.99)
    app = create_app(database_url="sqlite://", seed_enabled=False, scheduler_enabled=False,
                     hints=hint_service("", "deepseek-flash"), wiki=client)
    with TestClient(app) as test_client:
        app.state.bot_mover = bot_mover(app.state.arena, "", "deepseek-flash",
                                        client=fake_llm(answer('{"choice": "Nintendo Switch", "reason": "Consoles"}')),
                                        rng=mover_rng)
        yield test_client


def test_arena_http_endpoints(api):
    add_pairs([{"theme": "video_games", "start_title": "Minecraft", "target_title": "Japan",
                "path": ["Minecraft", "Nintendo Switch", "Japan"], "hops": 2}])
    pair = api.post("/internal/arena/pair", json={"theme": None, "warm": False})
    assert pair.status_code == 200
    assert pair.json() == {"start_title": "Minecraft", "target_title": "Japan", "shortest_hops": 2,
                           "shortest_path": ["Minecraft", "Nintendo Switch", "Japan"], "theme": "video_games"}
    assert api.post("/internal/arena/pair", json={"theme": "nope"}).status_code == 422

    body = {"title": "Minecraft", "target": "Japan", "utc_date": "2026-12-02"}
    assert api.post("/internal/arena/proximity", json=body).json() == {"proximity": "two_clicks"}
    assert api.post("/internal/arena/proximity", json={**body, "title": "Nope nope"}).status_code == 404

    move = api.post("/internal/arena/bot_move", json={"current_title": "Minecraft", "target_title": "Japan",
                                                     "visited": ["Minecraft"], "skill": 0.8, "utc_date": "2026-12-02"})
    assert move.status_code == 200
    assert move.json() == {"choice": "Nintendo Switch", "reason": "Consoles", "source": "llm"}
    direct = api.post("/internal/arena/bot_move", json={"current_title": "Nintendo Switch", "target_title": "Japan"})
    assert direct.json()["source"] == "direct"
    assert api.post("/internal/arena/bot_move", json={"current_title": "Minecraft", "target_title": "Japan", "skill": 2}).status_code == 422


def test_arena_pair_without_pairs_is_503(api):
    assert api.post("/internal/arena/pair", json={}).status_code == 503


def test_pick_pair_skips_todays_and_tomorrows_dailies(arena, monkeypatch):
    import app.arena.arena_service as arena_module

    monkeypatch.setattr(arena_module, "today_utc", lambda: day)
    add_pairs([
        {"theme": "general", "start_title": "Minecraft", "target_title": "Japan", "path": ["Minecraft", "Nintendo Switch", "Japan"],
         "hops": 2, "daily_date": day},
        {"theme": "general", "start_title": "Sweden", "target_title": "Japan", "path": ["Sweden", "Norway", "Japan"],
         "hops": 2, "daily_date": day + timedelta(days=1)},
        {"theme": "general", "start_title": "Mojang Studios", "target_title": "Japan", "path": ["Mojang Studios", "Microsoft", "Japan"],
         "hops": 2, "daily_date": day - timedelta(days=1)},
    ])
    assert {arena.pick_pair(None, random.Random(seed)).start_title for seed in range(30)} == {"Mojang Studios"}


def test_bot_context_skips_redirects_of_visited_articles(arena, race_world):
    # Minecraft links to "UK", a redirect of the already visited "United Kingdom"
    arena.articles.get_article("UK", day)  # caches the redirect resolution
    context = arena.bot_context("Minecraft", "Japan", None, ["United Kingdom"], day)
    assert "UK" not in context.links
    unvisited = arena.bot_context("Minecraft", "Japan", None, [], day)
    assert "UK" in unvisited.links
