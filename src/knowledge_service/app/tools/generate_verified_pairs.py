"""Generate app/seed/verified_pairs.json by running the real challenge generator against live Wikipedia.

    python -m app.tools.generate_verified_pairs --count 40 --db_url sqlite:////tmp/wikirun_pairs.db

Only pairs found live (source "wikidata": BFS + render check passed) are written.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

from app.challenge.challenge_generator import challenge_generator, no_challenge_error
from app.config import get_settings
from app.db import get_engine, init_engine
from app.logging_setup import configure_logging
from app.models import create_schema
from app.seed.seed_loader import ensure_candidate_pool, verified_pairs_path
from app.wiki.article_service import article_service
from app.wiki.wikipedia_client import wikipedia_client

logger = logging.getLogger("knowledge_service.generate_verified_pairs")


def write_pairs(path: Path, pairs: list[dict]) -> None:
    lines = [
        "{",
        f'"generated_at": {json.dumps(datetime.now(timezone.utc).isoformat())},',
        '"source": "live generation against en.wikipedia.org (bidirectional BFS + rendered-html link check)",',
        f'"pair_count": {len(pairs)},',
        '"pairs": [',
        ",\n".join(json.dumps(pair, ensure_ascii=False, separators=(",", ":")) for pair in pairs),
        "]",
        "}",
    ]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate pre-verified WikiRun pairs")
    parser.add_argument("--count", type=int, default=40)
    parser.add_argument("--max_seeds", type=int, default=200)
    parser.add_argument("--db_url", default="sqlite:///./verified_pairs_work.db")
    parser.add_argument("--output", type=Path, default=verified_pairs_path)
    parser.add_argument("--seed_prefix", default="verified_pairs_seed")
    args = parser.parse_args(argv)
    settings = get_settings()
    configure_logging(settings.log_level)
    init_engine(args.db_url)
    create_schema(get_engine())
    ensure_candidate_pool()
    # Offline tool: wait out Wikimedia's Retry-After instead of failing fast.
    client = wikipedia_client(settings.wiki_lang, settings.wikipedia_user_agent, 20.0, 6, max_wait_s=180.0)
    generator = challenge_generator(article_service(client), timeout_s=420.0, request_budget_size=60, max_pair_attempts=4, live_for_practice=True)
    pairs: dict[tuple[str, str], dict] = {}
    for index in range(args.max_seeds):
        if len(pairs) >= args.count:
            break
        seed = f"{args.seed_prefix}_{index:04d}"
        try:
            result = generator.generate(seed, 2, 4)
        except no_challenge_error:
            logger.info("seed_without_pair", extra={"seed": seed})
            continue
        if result.source != "wikidata":
            continue
        key = (result.start_title, result.target_title)
        if key not in pairs:
            pairs[key] = {
                "start_title": result.start_title,
                "target_title": result.target_title,
                "path": result.shortest_path,
                "hops": result.shortest_hops,
                "verified_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            print(f"[{len(pairs)}/{args.count}] {' -> '.join(result.shortest_path)}", flush=True)
    ordered = sorted(pairs.values(), key=lambda pair: (pair["start_title"], pair["target_title"]))
    write_pairs(args.output, ordered)
    print(f"wrote {len(ordered)} pairs to {args.output} ({client.request_count} Wikipedia requests)")
    return 0 if len(ordered) >= args.count else 1


if __name__ == "__main__":
    sys.exit(main())
