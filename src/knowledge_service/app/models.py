"""knowledge_db data model: Wikipedia article cache + daily pins, redirects, summaries, Wikidata candidate pool,
verified start/target pairs and generated challenges."""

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
    __tablename__ = "verified_pair"

    start_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    target_title: Mapped[str] = mapped_column(String(512), primary_key=True)
    path: Mapped[list] = mapped_column(json_type)
    hops: Mapped[int] = mapped_column(Integer)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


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


def create_schema(engine) -> None:  # noqa: ANN001
    base_model.metadata.create_all(engine)
