"""knowledge_db data model: Wikipedia article cache + daily pins, redirects, summaries, Wikidata candidate pool,
verified start/target pairs and generated challenges."""

import re
from datetime import date, datetime, timezone

from sqlalchemy import JSON, BigInteger, Date, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

json_type = JSON().with_variant(JSONB(), "postgresql")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class base_model(DeclarativeBase):
    pass


class article_revision_model(base_model):
    """One rendered (sanitised + link-rewritten) revision of a Wikipedia article."""

    __tablename__ = "article_revision"
    __table_args__ = (Index("ix_article_revision_title", "lang", "title"),)

    lang: Mapped[str] = mapped_column(String(16), primary_key=True)
    revision_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    title: Mapped[str] = mapped_column(String(512))
    display_title: Mapped[str] = mapped_column(String(512))
    html: Mapped[str] = mapped_column(Text)
    links: Mapped[list] = mapped_column(json_type)  # race-valid normalised titles, first-appearance order
    render_version: Mapped[int] = mapped_column(Integer, default=1)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class article_pin_model(base_model):
    """Fairness: the first fetch of a title on a UTC date pins its revision for everybody that day."""

    __tablename__ = "article_pin"

    lang: Mapped[str] = mapped_column(String(16), primary_key=True)
    title: Mapped[str] = mapped_column(String(512), primary_key=True)
    utc_date: Mapped[date] = mapped_column(Date, primary_key=True)
    revision_id: Mapped[int] = mapped_column(BigInteger)
    pinned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class redirect_model(base_model):
    """Normalised title -> canonical main-namespace title (identity rows mark canonical titles)."""

    __tablename__ = "redirect"

    lang: Mapped[str] = mapped_column(String(16), primary_key=True)
    from_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    to_title: Mapped[str] = mapped_column(String(512))
    display_title: Mapped[str | None] = mapped_column(String(512), nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class article_summary_model(base_model):
    __tablename__ = "article_summary"

    lang: Mapped[str] = mapped_column(String(16), primary_key=True)
    title: Mapped[str] = mapped_column(String(512), primary_key=True)
    display_title: Mapped[str] = mapped_column(String(512))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    extract: Mapped[str | None] = mapped_column(Text, nullable=True)
    thumbnail_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class candidate_snapshot_model(base_model):
    __tablename__ = "candidate_snapshot"

    snapshot_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    status: Mapped[str] = mapped_column(String(16), index=True)  # building|active|retired|failed
    source: Mapped[str] = mapped_column(String(16))  # wikidata|seed
    source_query_hash: Mapped[str] = mapped_column(String(64))
    candidate_count: Mapped[int] = mapped_column(Integer, default=0)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)


class candidate_model(base_model):
    __tablename__ = "candidate"

    snapshot_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidate_snapshot.snapshot_id", ondelete="CASCADE"), primary_key=True
    )
    qid: Mapped[str] = mapped_column(String(32), primary_key=True)
    enwiki_title: Mapped[str] = mapped_column(String(512))
    label_en: Mapped[str] = mapped_column(String(512))
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    sitelinks: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(64))


class verified_pair_model(base_model):
    """Render-verified start/target pairs per theme (fallback when Wikipedia is unreachable, practice races)."""

    __tablename__ = "verified_pair"

    theme: Mapped[str] = mapped_column(String(32), primary_key=True, default="general", server_default="general")
    start_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    target_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    path: Mapped[list] = mapped_column(json_type)
    hops: Mapped[int] = mapped_column(Integer)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    # latest UTC date this pair was (or will be) a daily race: practice/arena/fallback picks skip pairs whose
    # daily_date is today or later, so nobody can rehearse (or be spoiled on) a live daily route
    daily_date: Mapped[date | None] = mapped_column(Date, nullable=True)


def not_a_live_daily(today: date):  # noqa: ANN201
    """verified_pair filter for practice/arena/fallback picks: skip today's (and pregenerated future) daily pairs."""
    from sqlalchemy import or_

    return or_(verified_pair_model.daily_date.is_(None), verified_pair_model.daily_date < today)


class generated_challenge_model(base_model):
    """Makes generate_challenge stable for a (seed, candidate pool, hop bounds) once it succeeded."""

    __tablename__ = "generated_challenge"

    cache_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    seed: Mapped[str] = mapped_column(String(200))
    start_title: Mapped[str] = mapped_column(String(512))
    target_title: Mapped[str] = mapped_column(String(512))
    shortest_path: Mapped[list] = mapped_column(json_type)
    shortest_hops: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class arena_backlinks_model(base_model):
    """Arena proximity: pages linking to a target (namespace 0, up to 500) cached per pinned target revision."""

    __tablename__ = "arena_backlinks"

    lang: Mapped[str] = mapped_column(String(16), primary_key=True)
    target_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    target_revision: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    backlinks: Mapped[list] = mapped_column(json_type)
    aliases: Mapped[list] = mapped_column(json_type)  # redirect titles of the target
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


def create_schema(engine) -> None:  # noqa: ANN001
    base_model.metadata.create_all(engine)
    upgrade_schema(engine)
    backfill_daily_dates(engine)


def upgrade_schema(engine) -> None:  # noqa: ANN001
    """In-place upgrades of tables created by older versions (create_all never alters an existing table).

    v3 themes: verified_pair gains `theme` (existing pairs become `general`) and its primary key becomes
    (theme, start_title, target_title).
    Daily spoiler guard: verified_pair gains a nullable `daily_date` (filled by backfill_daily_dates)."""
    if engine.dialect.name != "postgresql":
        return
    with engine.begin() as connection:
        has_theme = connection.exec_driver_sql(
            "SELECT 1 FROM information_schema.columns WHERE table_name = 'verified_pair' AND column_name = 'theme'"
        ).first()
        if has_theme is None:
            connection.exec_driver_sql("LOCK TABLE verified_pair IN ACCESS EXCLUSIVE MODE")
            connection.exec_driver_sql(
                "ALTER TABLE verified_pair ADD COLUMN IF NOT EXISTS theme varchar(32) NOT NULL DEFAULT 'general'"
            )
            connection.exec_driver_sql(
                "ALTER TABLE verified_pair DROP CONSTRAINT IF EXISTS verified_pair_pkey, "
                "ADD CONSTRAINT verified_pair_pkey PRIMARY KEY (theme, start_title, target_title)"
            )
        has_daily_date = connection.exec_driver_sql(
            "SELECT 1 FROM information_schema.columns WHERE table_name = 'verified_pair' AND column_name = 'daily_date'"
        ).first()
        if has_daily_date is None:
            connection.exec_driver_sql("ALTER TABLE verified_pair ADD COLUMN IF NOT EXISTS daily_date date")


daily_seed_pattern = re.compile(r"\d{4}-\d{2}-\d{2}")


def backfill_daily_dates(engine) -> int:  # noqa: ANN001
    """Mark verified pairs that already served as a daily (generated_challenge rows under a "YYYY-MM-DD" seed).

    Idempotent (only ever moves daily_date forward), so it runs on every start-up; it is what keeps dailies that were
    added to verified_pair before daily_date existed (e.g. today's five) out of practice/arena picks."""
    from sqlalchemy import or_, select, update

    with engine.begin() as connection:
        rows = connection.execute(
            select(generated_challenge_model.seed, generated_challenge_model.start_title, generated_challenge_model.target_title)
        ).all()
        latest: dict[tuple[str, str], date] = {}
        for seed, start_title, target_title in rows:
            if not daily_seed_pattern.fullmatch(seed or ""):
                continue
            try:
                day = date.fromisoformat(seed)
            except ValueError:
                continue
            key = (start_title, target_title)
            if key not in latest or latest[key] < day:
                latest[key] = day
        updated = 0
        for (start_title, target_title), day in latest.items():
            result = connection.execute(
                update(verified_pair_model)
                .where(
                    verified_pair_model.start_title == start_title,
                    verified_pair_model.target_title == target_title,
                    or_(verified_pair_model.daily_date.is_(None), verified_pair_model.daily_date < day),
                )
                .values(daily_date=day)
            )
            updated += int(result.rowcount or 0)
    return updated
