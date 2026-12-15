"""Generate app/seed/verified_pairs.json by running the real challenge generator against live Wikipedia.

    python -m app.tools.generate_verified_pairs --count 40 --db_url sqlite:////tmp/wikirun_pairs.db
    python -m app.tools.generate_verified_pairs --theme video_games --count 8 --max_minutes 9 \\
        --db_url sqlite:////tmp/wikirun_pairs.db

Only pairs found live (source "wikidata": BFS + render check passed) are written. Each pair carries its `theme`
(start AND target come from that theme's pool). The output file is merged: pairs of other themes are kept, and
`--count` is the number of pairs wanted for the chosen theme (pairs already in the file count). Reusing the same
`--db_url` keeps the article cache and the per-seed results, so an interrupted run resumes cheaply.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from app.challenge.challenge_generator import challenge_generator, no_challenge_error
from app.challenge.themes import default_theme, theme_ids
from app.config import get_settings
from app.db import get_engine, init_engine
from app.importer.candidate_importer import source_query_hash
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


def read_pairs(path: Path) -> list[dict]:
    if not path.exists():
        return []
    pairs = json.loads(path.read_text(encoding="utf-8")).get("pairs", [])
    return [{"theme": pair.get("theme") or default_theme, **pair} for pair in pairs]


def ordered_pairs(pairs: list[dict]) -> list[dict]:
    """General first, then the themes in catalog order; alphabetical inside a theme. `theme` is the first key."""
    rank = {theme: index for index, theme in enumerate(theme_ids)}
    rows = [{"theme": pair["theme"], **{k: v for k, v in pair.items() if k != "theme"}} for pair in pairs]
    return sorted(rows, key=lambda pair: (rank.get(pair["theme"], 99), pair["start_title"], pair["target_title"]))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate pre-verified WikiRun pairs")
    parser.add_argument("--theme", choices=theme_ids, default=default_theme)
    parser.add_argument("--count", type=int, default=40, help="pairs wanted for the theme (existing ones count)")
    parser.add_argument("--max_seeds", type=int, default=200)
    parser.add_argument("--first_seed", type=int, default=0, help="skip seeds below this index (resume)")
    parser.add_argument("--min_hops", type=int, default=2)
    parser.add_argument("--max_hops", type=int, default=4)
    parser.add_argument("--max_minutes", type=float, default=0, help="stop starting new seeds after this (0 = no limit)")
    parser.add_argument("--seed_timeout_s", type=float, default=420.0, help="live generation budget per seed (seconds)")
    parser.add_argument("--request_budget", type=int, default=60, help="uncached Wikipedia requests per seed")
    parser.add_argument("--db_url", default="sqlite:///./verified_pairs_work.db")
    parser.add_argument("--output", type=Path, default=verified_pairs_path)
    parser.add_argument("--seed_prefix", default="verified_pairs_seed")
    args = parser.parse_args(argv)
    if not 2 <= args.min_hops <= args.max_hops <= 6:
        parser.error("hop bounds must satisfy 2 <= min_hops <= max_hops <= 6")
    settings = get_settings()
    configure_logging(settings.log_level)
    init_engine(args.db_url)
    create_schema(get_engine())
    ensure_candidate_pool(current_query_hash=source_query_hash(settings.candidate_min_sitelinks))
    # Offline tool: wait out Wikimedia's Retry-After instead of failing fast.
    client = wikipedia_client(settings.wiki_lang, settings.wikipedia_user_agent, 20.0, 6, max_wait_s=180.0)
    generator = challenge_generator(
        article_service(client), timeout_s=args.seed_timeout_s, request_budget_size=args.request_budget, max_pair_attempts=4,
        live_for_practice=True,
    )
    existing = read_pairs(args.output)
    pairs: dict[tuple[str, str, str], dict] = {(p["theme"], p["start_title"], p["target_title"]): p for p in existing}

    def theme_count() -> int:
        return sum(1 for key in pairs if key[0] == args.theme)

    deadline = time.monotonic() + args.max_minutes * 60 if args.max_minutes > 0 else None
    prefix = args.seed_prefix if args.theme == default_theme else f"{args.seed_prefix}_{args.theme}"
    last_index = args.first_seed - 1
    for index in range(args.first_seed, args.max_seeds):
        if theme_count() >= args.count or (deadline is not None and time.monotonic() > deadline):
            break
        last_index = index
        seed = f"{prefix}_{index:04d}"
        try:
            result = generator.generate(seed, args.min_hops, args.max_hops, theme=args.theme)
        except no_challenge_error:
            logger.info("seed_without_pair", extra={"seed": seed})
            continue
        if result.source != "wikidata":
            continue
        key = (args.theme, result.start_title, result.target_title)
        if key not in pairs:
            pairs[key] = {
                "theme": args.theme,
                "start_title": result.start_title,
                "target_title": result.target_title,
                "path": result.shortest_path,
                "hops": result.shortest_hops,
                "verified_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            print(f"[{args.theme} {theme_count()}/{args.count}] {' -> '.join(result.shortest_path)}", flush=True)
            write_pairs(args.output, ordered_pairs(list(pairs.values())))  # keep progress if interrupted
    ordered = ordered_pairs(list(pairs.values()))
    write_pairs(args.output, ordered)
    print(
        f"wrote {len(ordered)} pairs ({theme_count()} for {args.theme}) to {args.output}; "
        f"last seed index {last_index}; {client.request_count} Wikipedia requests"
    )
    return 0 if theme_count() >= args.count else 1


if __name__ == "__main__":
    sys.exit(main())
