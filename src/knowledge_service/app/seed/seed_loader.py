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


def ensure_candidate_pool(path: Path = candidate_pool_path, min_candidates: int = 2) -> str | None:
    with session_scope() as session:
        active = get_active_snapshot(session)
        if active is not None:
            return active.snapshot_id
    if not path.exists():
        logger.warning("candidate_seed_missing", extra={"path": str(path)})
        return None
    query_hash, candidates = read_pool_file(path)
    logger.info("candidate_seed_loading", extra={"candidate_count": len(candidates)})
    return persist_and_activate(candidates, "seed", query_hash, min_candidates)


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
