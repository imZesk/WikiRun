"""Candidate-pool snapshots: building -> (validate) -> active; the previous active one becomes retired.

A failed import is marked "failed" and the previous active pool keeps serving.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from datetime import datetime, timezone

from sqlalchemy import delete, func, insert, select, update

from app.db import session_scope
from app.models import candidate_model, candidate_snapshot_model, utc_now

logger = logging.getLogger("knowledge_service.candidate_store")

_cache_lock = threading.Lock()
_cache: dict[str, object] = {"loaded_at": 0.0, "snapshot_id": None, "rows": []}
cache_ttl_s = 30.0


class candidate_validation_error(Exception):
    pass


def invalidate_cache() -> None:
    with _cache_lock:
        _cache["loaded_at"] = 0.0


def get_active_snapshot(session) -> candidate_snapshot_model | None:  # noqa: ANN001
    return session.scalars(
        select(candidate_snapshot_model)
        .where(candidate_snapshot_model.status == "active")
        .order_by(candidate_snapshot_model.activated_at.desc().nulls_last(), candidate_snapshot_model.created_at.desc())
        .limit(1)
    ).first()


def active_candidates() -> tuple[str | None, list[dict]]:
    """(active snapshot id, candidates sorted by category then qid) with a short in-memory cache."""
    with _cache_lock:
        if time.monotonic() - float(_cache["loaded_at"]) < cache_ttl_s:  # type: ignore[arg-type]
            return _cache["snapshot_id"], list(_cache["rows"])  # type: ignore[return-value]
    with session_scope() as session:
        snapshot = get_active_snapshot(session)
        rows: list[dict] = []
        snapshot_id = snapshot.snapshot_id if snapshot is not None else None
        if snapshot_id is not None:
            for item in session.scalars(
                select(candidate_model)
                .where(candidate_model.snapshot_id == snapshot_id)
                .order_by(candidate_model.category, candidate_model.qid)
            ):
                rows.append(
                    {
                        "qid": item.qid,
                        "enwiki_title": item.enwiki_title,
                        "label_en": item.label_en,
                        "description_en": item.description_en,
                        "sitelinks": item.sitelinks,
                        "category": item.category,
                    }
                )
    with _cache_lock:
        _cache.update({"loaded_at": time.monotonic(), "snapshot_id": snapshot_id, "rows": rows})
    return snapshot_id, list(rows)


def candidate_count() -> int:
    return len(active_candidates()[1])


def validate_candidates(candidates: list[dict], min_candidates: int) -> list[str]:
    problems: list[str] = []
    if len(candidates) < min_candidates:
        problems.append(f"too few candidates: {len(candidates)} < {min_candidates}")
    categories = {row["category"] for row in candidates}
    if len(categories) < 2:
        problems.append("candidates must span at least two categories")
    return problems


def persist_and_activate(
    candidates: list[dict], source: str, source_query_hash: str, min_candidates: int, retained_snapshots: int = 3
) -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    snapshot_id = f"pool_{stamp}_{uuid.uuid4().hex[:8]}"
    with session_scope() as session:
        session.add(
            candidate_snapshot_model(
                snapshot_id=snapshot_id, status="building", source=source, source_query_hash=source_query_hash
            )
        )
    try:
        problems = validate_candidates(candidates, min_candidates)
        if problems:
            raise candidate_validation_error("; ".join(problems))
        with session_scope() as session:
            session.execute(
                insert(candidate_model),
                [
                    {
                        "snapshot_id": snapshot_id,
                        "qid": row["qid"],
                        "enwiki_title": row["enwiki_title"],
                        "label_en": row.get("label_en") or row["enwiki_title"],
                        "description_en": row.get("description_en"),
                        "sitelinks": int(row.get("sitelinks") or 0),
                        "category": row["category"],
                    }
                    for row in candidates
                ],
            )
        with session_scope() as session:
            session.execute(
                update(candidate_snapshot_model)
                .where(candidate_snapshot_model.status == "active", candidate_snapshot_model.snapshot_id != snapshot_id)
                .values(status="retired")
            )
            session.execute(
                update(candidate_snapshot_model)
                .where(candidate_snapshot_model.snapshot_id == snapshot_id)
                .values(status="active", activated_at=utc_now(), candidate_count=len(candidates))
            )
    except Exception as error:
        logger.error("candidate_snapshot_failed", extra={"snapshot_id": snapshot_id, "reason": str(error)})
        with session_scope() as session:
            session.execute(delete(candidate_model).where(candidate_model.snapshot_id == snapshot_id))
            session.execute(
                update(candidate_snapshot_model)
                .where(candidate_snapshot_model.snapshot_id == snapshot_id)
                .values(status="failed", failure_reason=str(error)[:2000])
            )
        raise
    finally:
        invalidate_cache()
    logger.info("candidate_snapshot_activated", extra={"snapshot_id": snapshot_id, "candidate_count": len(candidates)})
    prune_retired(retained_snapshots)
    return snapshot_id


def prune_retired(retained_snapshots: int) -> None:
    with session_scope() as session:
        retired = session.scalars(
            select(candidate_snapshot_model.snapshot_id)
            .where(candidate_snapshot_model.status.in_(("retired", "failed")))
            .order_by(candidate_snapshot_model.created_at.desc())
        ).all()
        for snapshot_id in retired[retained_snapshots:]:
            session.execute(delete(candidate_model).where(candidate_model.snapshot_id == snapshot_id))
            session.execute(delete(candidate_snapshot_model).where(candidate_snapshot_model.snapshot_id == snapshot_id))


def snapshot_count(session) -> int:  # noqa: ANN001
    return int(session.scalar(select(func.count()).select_from(candidate_snapshot_model)) or 0)
