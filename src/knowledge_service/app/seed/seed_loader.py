"""Offline-first startup: load the committed candidate pool when no pool is active, and make sure every committed
pre-verified pair is present in verified_pair (fallback when Wikipedia is unreachable)."""

from __future__ import annotations

import json
import logging
from datetime import datetime
from pathlib import Path

from app.db import insert_ignore, session_scope
from app.importer.candidate_importer import read_pool_file
from app.importer.candidate_store import get_active_snapshot, persist_and_activate
from app.models import utc_now, verified_pair_model

logger = logging.getLogger("knowledge_service.seed_loader")

seed_dir = Path(__file__).parent
candidate_pool_path = seed_dir / "candidate_pool.json"
verified_pairs_path = seed_dir / "verified_pairs.json"


def ensure_candidate_pool(
    path: Path = candidate_pool_path, min_candidates: int = 2, current_query_hash: str | None = None
) -> str | None:
    """Load the committed pool when none is active, or when the active pool was built from older category queries
    (e.g. before the themed categories existed) and the committed seed matches the current queries."""
    with session_scope() as session:
        active = get_active_snapshot(session)
        active_id = active.snapshot_id if active is not None else None
        active_hash = active.source_query_hash if active is not None else None
    if not path.exists():
        if active_id is None:
            logger.warning("candidate_seed_missing", extra={"path": str(path)})
        return active_id
    if active_id is not None:
        if current_query_hash is None or active_hash == current_query_hash:
            return active_id
        seed_hash = read_pool_hash(path)
        if seed_hash != current_query_hash or seed_hash == active_hash:
            return active_id
        logger.info("candidate_pool_outdated", extra={"active_snapshot_id": active_id})
    query_hash, candidates = read_pool_file(path)
    logger.info("candidate_seed_loading", extra={"candidate_count": len(candidates)})
    return persist_and_activate(candidates, "seed", query_hash, min_candidates)


def read_pool_hash(path: Path) -> str | None:
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("source_query_hash")
    except (OSError, ValueError):
        return None


def load_verified_pairs(path: Path = verified_pairs_path) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))["pairs"]


def ensure_verified_pairs(path: Path = verified_pairs_path) -> int:
    pairs = load_verified_pairs(path)
    rows = []
    for pair in pairs:
        verified_at = pair.get("verified_at")
        rows.append(
            {
                "theme": pair.get("theme") or "general",
                "start_title": pair["start_title"],
                "target_title": pair["target_title"],
                "path": pair["path"],
                "hops": int(pair["hops"]),
                "verified_at": datetime.fromisoformat(verified_at) if verified_at else utc_now(),
            }
        )
    with session_scope() as session:
        insert_ignore(session, verified_pair_model, rows)
    return len(rows)
