import pytest
from sqlalchemy import select

from app.db import session_scope
from app.importer.candidate_importer import build_candidates, build_category_query, category_queries, read_pool_file
from app.importer.candidate_store import active_candidates, candidate_validation_error, persist_and_activate
from app.importer.sparql_client import sparql_error
from app.models import candidate_snapshot_model
from app.challenge.themes import in_theme, themes
from app.importer.candidate_importer import curated, source_query_hash
from app.seed.seed_loader import candidate_pool_path, ensure_candidate_pool


class fake_sparql:
    def __init__(self, fail_categories=()):
        self.fail_patterns = [q.pattern for q in category_queries if q.category in fail_categories]
        self.queries = []

    def select(self, query):
        self.queries.append(query)
        if "VALUES ?item" in query:
            return [
                {"item": "http://www.wikidata.org/entity/Q17", "label": "Japan", "desc": "island country in East Asia"},
                {"item": "http://www.wikidata.org/entity/Q49740", "label": "Minecraft", "desc": "2011 video game"},
            ]
        if any(pattern in query for pattern in self.fail_patterns):
            raise sparql_error("timeout")
        if "Q6256" in query:
            return [
                {"item": "http://www.wikidata.org/entity/Q17", "title": "Japan", "links": "300"},
                {"item": "http://www.wikidata.org/entity/Q30", "title": "United States", "links": "320"},
            ]
        if "Q7889" in query:
            return [
                {"item": "http://www.wikidata.org/entity/Q49740", "title": "Minecraft", "links": "90"},
                {"item": "http://www.wikidata.org/entity/Q17", "title": "Japan", "links": "300"},  # duplicate qid
                {"item": "http://www.wikidata.org/entity/Q999", "title": "Category:Bad", "links": "99"},
            ]
        return []


def test_category_query_shape():
    query = build_category_query(category_queries[0], 50)
    assert "schema:isPartOf <https://en.wikipedia.org/>" in query
    assert "FILTER(?links >= 100)" in query and "ORDER BY DESC(?links)" in query


def test_build_candidates_dedupes_and_tolerates_failures():
    candidates = build_candidates(fake_sparql(fail_categories=("film",)), 50)
    by_qid = {row["qid"]: row for row in candidates}
    assert set(by_qid) == {"Q17", "Q30", "Q49740"}
    assert by_qid["Q17"]["category"] == "country"  # first category wins
    assert by_qid["Q49740"]["description_en"] == "2011 video game"
    assert by_qid["Q30"]["label_en"] == "United States"  # falls back to the title


def test_persist_activate_and_failed_import_keeps_previous(database):
    rows = build_candidates(fake_sparql(), 50)
    first = persist_and_activate(rows, "wikidata", "hash", min_candidates=2)
    with pytest.raises(candidate_validation_error):
        persist_and_activate(rows[:1], "wikidata", "hash", min_candidates=2)
    snapshot_id, active = active_candidates()
    assert snapshot_id == first and len(active) == 3
    with session_scope() as session:
        statuses = sorted(session.scalars(select(candidate_snapshot_model.status)).all())
    assert statuses == ["active", "failed"]


def test_committed_pool_seed_loads(database):
    query_hash, candidates = read_pool_file(candidate_pool_path)
    assert len(candidates) >= 300
    assert len({row["category"] for row in candidates}) >= 10
    assert all(row["sitelinks"] >= 15 and row["enwiki_title"] and row["qid"].startswith("Q") for row in candidates)
    snapshot_id = ensure_candidate_pool()
    assert snapshot_id is not None
    assert ensure_candidate_pool() == snapshot_id  # idempotent
    assert len(active_candidates()[1]) == len(candidates)


def test_curated_categories_keep_their_own_threshold():
    query = build_category_query(curated("video_game_character", ["Mario", "Lara Croft"], min_sitelinks=15), 50)
    assert 'VALUES ?title { "Mario"@en "Lara Croft"@en }' in query and "FILTER(?links >= 15)" in query


def test_every_theme_has_categories_and_a_big_enough_committed_pool():
    known = {query.category for query in category_queries}
    _hash, candidates = read_pool_file(candidate_pool_path)
    for theme in themes:
        assert theme.categories <= known, theme.theme
        size = sum(1 for row in candidates if in_theme(theme.theme, row["category"]))
        assert size >= 60, f"{theme.theme}: only {size} candidates"


def test_outdated_active_pool_is_replaced_by_the_committed_seed(database):
    old = [{"qid": "Q17", "enwiki_title": "Japan", "label_en": "Japan", "sitelinks": 300, "category": "country"},
           {"qid": "Q49740", "enwiki_title": "Minecraft", "label_en": "Minecraft", "sitelinks": 90, "category": "video_game"}]
    old_id = persist_and_activate(old, "seed", "old_hash", min_candidates=2)
    seed_hash, candidates = read_pool_file(candidate_pool_path)
    assert ensure_candidate_pool() == old_id  # without the current hash nothing changes
    assert seed_hash == source_query_hash(50)  # the committed seed matches the current category queries
    new_id = ensure_candidate_pool(current_query_hash=seed_hash)
    assert new_id != old_id and len(active_candidates()[1]) == len(candidates)
    assert ensure_candidate_pool(current_query_hash=seed_hash) == new_id
