"""Builds the candidate pool of well-known topics from the Wikidata SPARQL endpoint (the Web of Data source).

Each category is a small SPARQL pattern; every query keeps only items with an English Wikipedia article and at least
`min_sitelinks` sitelinks, ranked by sitelinks. A category whose query fails or times out is skipped (logged), the
pool is deduplicated by qid and by enwiki title, and labels/descriptions are fetched in batches.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from app.importer.sparql_client import sparql_client, sparql_error
from app.wiki.titles import is_article_title, normalise_title

logger = logging.getLogger("knowledge_service.candidate_importer")

entity_prefix = "http://www.wikidata.org/entity/"
qid_pattern = re.compile(r"^Q\d+$")
values_batch_size = 150


@dataclass(frozen=True, slots=True)
class category_query:
    category: str
    pattern: str  # SPARQL triple patterns binding ?item and ?links
    limit: int
    min_sitelinks: int = 50


category_queries: list[category_query] = [
    category_query("country", "?item wdt:P31 wd:Q6256 ; wikibase:sitelinks ?links .", 70, 100),
    category_query("city", "?item wdt:P31 wd:Q1549591 ; wikibase:sitelinks ?links .", 70, 100),
    category_query("human", "?item wdt:P106 wd:Q169470 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("human", "?item wdt:P106 wd:Q1028181 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("human", "?item wdt:P106 wd:Q36834 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("human", "?item wdt:P106 wd:Q4964182 ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .", 25, 100),
    category_query("film", "?item wdt:P31 wd:Q11424 ; wikibase:sitelinks ?links .", 60),
    category_query("video_game", "?item wdt:P31 wd:Q7889 ; wikibase:sitelinks ?links .", 50),
    category_query("musical_group", "?item wdt:P31 wd:Q215380 ; wikibase:sitelinks ?links .", 50),
    category_query("novel", "?item wdt:P31 wd:Q7725634 ; wdt:P7937 wd:Q8261 ; wikibase:sitelinks ?links .", 50),
    category_query("animal_taxon", "?item wdt:P31 wd:Q55983715 ; wikibase:sitelinks ?links .", 40, 80),
    category_query(
        "animal_taxon",
        "?item wdt:P171/wdt:P171/wdt:P171? wd:Q7377 . ?item wdt:P31 wd:Q16521 ; wikibase:sitelinks ?links .",
        25,
        70,
    ),
    category_query("scientific_concept", "?item wdt:P31 wd:Q11862829 ; wikibase:sitelinks ?links .", 60, 70),
    category_query("scientific_concept", "?item wdt:P31 wd:Q17737 ; wikibase:sitelinks ?links .", 20),
    category_query("sport", "?item wdt:P31 wd:Q31629 ; wikibase:sitelinks ?links .", 50),
    category_query(
        "invention",
        "?item wdt:P61 ?inventor ; wikibase:sitelinks ?links . FILTER NOT EXISTS { ?item wdt:P625 ?coordinates } "
        "FILTER NOT EXISTS { ?item wdt:P397 ?parent_body } FILTER NOT EXISTS { ?item wdt:P31 wd:Q11344 }",
        50,
        70,
    ),
    category_query("company", "?item wdt:P31 wd:Q891723 ; wikibase:sitelinks ?links .", 50),
    category_query("landmark", "?item wdt:P1435 wd:Q9259 ; wikibase:sitelinks ?links .", 50, 70),
]


def source_query_hash(min_sitelinks: int) -> str:
    text = ";".join(f"{q.category}:{q.pattern}:{q.limit}:{max(q.min_sitelinks, min_sitelinks)}" for q in category_queries)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _qid(uri: str) -> str | None:
    if not uri.startswith(entity_prefix):
        return None
    value = uri[len(entity_prefix):]
    return value if qid_pattern.match(value) else None


def build_category_query(query: category_query, min_sitelinks: int) -> str:
    threshold = max(query.min_sitelinks, min_sitelinks)
    return f"""SELECT DISTINCT ?item ?title ?links WHERE {{
  {query.pattern}
  FILTER(?links >= {threshold})
  ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
}} ORDER BY DESC(?links) LIMIT {query.limit}"""


def fetch_labels(client: sparql_client, qids: list[str]) -> dict[str, dict]:
    labels: dict[str, dict] = {}
    for start in range(0, len(qids), values_batch_size):
        batch = qids[start : start + values_batch_size]
        query = f"""SELECT ?item ?label ?desc WHERE {{
  VALUES ?item {{ {" ".join(f"wd:{qid}" for qid in batch)} }}
  OPTIONAL {{ ?item rdfs:label ?label . FILTER(LANG(?label) = "en") }}
  OPTIONAL {{ ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }}
}}"""
        for row in client.select(query):
            qid = _qid(row["item"])
            if qid and qid not in labels:
                labels[qid] = {"label_en": row.get("label"), "description_en": row.get("desc")}
    return labels


def build_candidates(client: sparql_client, min_sitelinks: int = 50) -> list[dict]:
    candidates: dict[str, dict] = {}
    seen_titles: set[str] = set()
    for query in category_queries:
        try:
            rows = client.select(build_category_query(query, min_sitelinks))
        except sparql_error as error:
            logger.warning("category_query_failed", extra={"category": query.category, "error": str(error)[:200]})
            continue
        added = 0
        for row in rows:
            qid = _qid(row["item"])
            title = normalise_title(row.get("title"))
            if not qid or title is None or not is_article_title(title):
                continue
            if qid in candidates or title in seen_titles:
                continue
            candidates[qid] = {
                "qid": qid,
                "enwiki_title": title,
                "label_en": None,
                "description_en": None,
                "sitelinks": int(row["links"]),
                "category": query.category,
            }
            seen_titles.add(title)
            added += 1
        logger.info("category_loaded", extra={"category": query.category, "added": added})
    labels = fetch_labels(client, list(candidates))
    for qid, row in candidates.items():
        label = labels.get(qid, {})
        row["label_en"] = (label.get("label_en") or row["enwiki_title"]).strip()
        row["description_en"] = label.get("description_en")
    return sorted(candidates.values(), key=lambda row: (row["category"], -row["sitelinks"], row["qid"]))


def write_pool_file(path: Path, candidates: list[dict], query_hash: str) -> None:
    lines = [
        "{",
        f'"generated_at": {json.dumps(datetime.now(timezone.utc).isoformat())},',
        '"source": "wikidata",',
        f'"source_query_hash": {json.dumps(query_hash)},',
        f'"candidate_count": {len(candidates)},',
        '"candidates": [',
        ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in candidates),
        "]",
        "}",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def read_pool_file(path: Path) -> tuple[str, list[dict]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("source_query_hash", "seed"), payload["candidates"]
