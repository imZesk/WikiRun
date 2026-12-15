import asyncio
from datetime import date

import httpx
import pytest

from app.db import session_scope, upsert
from app.hints.hint_service import grounding_builder, heuristic_hint, hint_grounding, hint_service, link_locations
from app.models import verified_pair_model
from tests.conftest import wiki_link

model = "deepseek-flash"
day = date(2026, 12, 2)


class fake_llm:
    """Stands in for httpx.AsyncClient pointed at the DeepSeek API."""

    def __init__(self, behaviour):
        self.behaviour = behaviour
        self.calls = []

    async def post(self, url, json):
        self.calls.append({"url": url, **json})
        return await self.behaviour()


def text_response(text, finish_reason="stop"):
    async def behaviour():
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        body = {"choices": [{"message": {"role": "assistant", "content": text}, "finish_reason": finish_reason}]}
        return httpx.Response(200, json=body, request=request)

    return behaviour


def run(coro):
    return asyncio.run(coro)


@pytest.fixture
def builder(articles, race_world):
    # Minecraft: the target Japan is two clicks away through "Nintendo Switch" (in the "Platforms" section)
    race_world.add_simple(
        "Minecraft", 101, ["Mojang Studios", "Sweden"], "2011 video game",
        extra_html='<h2>Platforms</h2><p>Runs on the ' + wiki_link("Nintendo Switch") + "</p>",
    )
    race_world.pages["Minecraft"].links.append("Nintendo Switch")
    return grounding_builder(articles)


def test_link_locations():
    html = (
        '<p><a class="wr_link" href="#/wiki/A" data-wr_target="A">A</a></p>'
        '<table class="infobox"><tr><td><a class="wr_link" href="#/wiki/B" data-wr_target="B">B</a></td></tr></table>'
        '<h2>History</h2><p><a class="wr_link" href="#/wiki/C" data-wr_target="C">C</a></p>'
        '<div class="navbox"><a class="wr_link" href="#/wiki/D" data-wr_target="D">D</a></div>'
    )
    locations, sections = link_locations(html)
    assert locations == {
        "A": "the introduction",
        "B": "the infobox",
        "C": "the “History” section",
        "D": "the navigation boxes at the bottom of the page",
    }
    assert sections == ["History"]


def test_grounding_finds_stepping_stones(builder):
    grounding = builder.build("Minecraft", "Japan", ["Minecraft"], day)
    assert grounding.direct_section is None
    assert [title for title, _ in grounding.bridges] == ["Nintendo Switch"]
    assert grounding.bridges[0][1] == "the “Platforms” section"
    assert grounding.target_description == "island country in East Asia"


def test_heuristic_is_spoiler_light(builder):
    result = heuristic_hint(builder.build("Minecraft", "Japan", [], day))
    assert result.source == "heuristic"
    assert "Platforms" in result.hint_text
    assert "Nintendo Switch" not in result.hint_text


def test_direct_link_hint(builder):
    result = heuristic_hint(builder.build("Nintendo Switch", "Japan", [], day))
    assert "linked right on this page" in result.hint_text


def test_known_path_hint(builder, race_world):
    with session_scope() as session:
        upsert(session, verified_pair_model, [{
            "start_title": "Mojang Studios", "target_title": "Stockholm", "path": ["Mojang Studios", "Sweden", "Stockholm"],
            "hops": 2,
        }], ["theme", "start_title", "target_title"])
    grounding = builder.build("Mojang Studios", "Stockholm", [], day)
    assert grounding.known_next == ("Sweden", "the introduction") and grounding.known_remaining == 1
    assert "Sweden" not in heuristic_hint(grounding).hint_text
    theme = heuristic_hint(hint_grounding("Norway", "Oslo", target_description="capital of Norway"))
    assert "capital of Norway" in theme.hint_text


def test_llm_hint_used_and_grounded(builder):
    llm = fake_llm(text_response("Think about the machines this game runs on, listed in its Platforms section."))
    service = hint_service(api_key="unused", model=model, client=llm)
    grounding = builder.build("Minecraft", "Japan", ["Minecraft"], day)
    result = run(service.hint(grounding))
    assert result.source == "llm"
    call = llm.calls[0]
    assert call["url"] == "/chat/completions" and call["model"] == model
    assert call["max_tokens"] == 1024 and call["reasoning_effort"] == "low"
    prompt = call["messages"][1]["content"]
    assert "Nintendo Switch" in prompt and "Platforms" in prompt and "island country in East Asia" in prompt


def test_llm_spoiler_is_rejected(builder):
    service = hint_service(api_key="unused", model=model, client=fake_llm(text_response("Click Nintendo Switch now.")))
    result = run(service.hint(builder.build("Minecraft", "Japan", [], day)))
    assert result.source == "heuristic"


def test_heuristic_when_no_api_key(builder):
    service = hint_service(api_key="", model=model)
    assert not service.llm_enabled
    assert run(service.hint(builder.build("Minecraft", "Japan", [], day))).source == "heuristic"


@pytest.mark.parametrize("failure", ["connect", "timeout", "empty", "http_401"])
def test_fallbacks(builder, failure):
    async def connect_error():
        raise httpx.ConnectError("boom", request=httpx.Request("POST", "https://api.deepseek.com/chat/completions"))

    async def slow():
        await asyncio.sleep(1)

    async def unauthorized():
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        return httpx.Response(401, json={"error": {"message": "bad key"}}, request=request)

    behaviours = {"connect": connect_error, "timeout": slow, "empty": text_response("", "length"), "http_401": unauthorized}
    service = hint_service(api_key="unused", model=model, timeout_s=0.05, client=fake_llm(behaviours[failure]))
    assert run(service.hint(builder.build("Minecraft", "Japan", [], day))).source == "heuristic"


def test_grounding_survives_backlink_outage(builder, race_world):
    builder.articles.get_article("Minecraft", day)
    builder.articles.summary("Japan")
    builder.articles.resolve("Japan")
    race_world.down = True
    grounding = builder.build("Minecraft", "Japan", [], day)
    assert grounding.bridges == []
    assert "Japan" in heuristic_hint(grounding).hint_text


def test_truncate_at_word_boundary():
    from app.hints.hint_service import truncate_at_word

    assert truncate_at_word("short hint", 400) == "short hint"
    text = "word " * 100  # 500 characters
    cut = truncate_at_word(text, 400)
    assert len(cut) <= 400 and cut.endswith("word…")
    assert truncate_at_word("x" * 500, 400) == "x" * 399 + "…"  # no space at all: hard cut


def test_long_llm_hint_is_cut_at_a_word(builder):
    long_text = "Think about which platform this game runs on and follow the hardware maker " * 8
    service = hint_service(api_key="unused", model=model, client=fake_llm(text_response(long_text)))
    result = run(service.hint(builder.build("Minecraft", "Japan", ["Minecraft"], day)))
    assert result.source == "llm" and len(result.hint_text) <= 400
    assert result.hint_text.endswith("…") and result.hint_text[:-1].split()[-1] in long_text.split()
