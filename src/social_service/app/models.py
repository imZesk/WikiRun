"""social_db schema (created with metadata.create_all at startup; all names snake_case)."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Engine,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

text_array = ARRAY(Text).with_variant(JSON(), "sqlite")
json_doc = JSONB().with_variant(JSON(), "sqlite")


class base_model(DeclarativeBase):
    pass


class profile(base_model):
    __tablename__ = "profile"

    user_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    nickname: Mapped[str] = mapped_column(String(20), unique=True)
    # lower(nickname) for case-insensitive lookups, unique as well
    nickname_key: Mapped[str] = mapped_column(String(20), unique=True)
    display_name: Mapped[str | None] = mapped_column(String(32))
    bio: Mapped[str | None] = mapped_column(String(280))
    avatar_file: Mapped[str | None] = mapped_column(String(64))
    banner_file: Mapped[str | None] = mapped_column(String(64))
    accent_color: Mapped[str] = mapped_column(String(16), default="blue")
    country_code: Mapped[str | None] = mapped_column(String(2), index=True)
    region_code: Mapped[str | None] = mapped_column(String(6))
    favorite_article: Mapped[str | None] = mapped_column(String(255))
    showcase_medals: Mapped[list[str]] = mapped_column(text_array, default=list)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class user_stats(base_model):
    __tablename__ = "user_stats"

    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    races_total: Mapped[int] = mapped_column(Integer, default=0)
    daily_played: Mapped[int] = mapped_column(Integer, default=0)
    daily_completed: Mapped[int] = mapped_column(Integer, default=0)
    daily_won: Mapped[int] = mapped_column(Integer, default=0)
    practice_played: Mapped[int] = mapped_column(Integer, default=0)
    practice_won: Mapped[int] = mapped_column(Integer, default=0)
    best_score: Mapped[int] = mapped_column(Integer, default=0)
    fastest_win_ms: Mapped[int | None] = mapped_column(Integer)
    fewest_hops_win: Mapped[int | None] = mapped_column(Integer)
    hops_won_total: Mapped[int] = mapped_column(Integer, default=0)
    total_clicks: Mapped[int] = mapped_column(Integer, default=0)
    total_time_ms: Mapped[int] = mapped_column(BigInteger, default=0)
    hints_used_total: Mapped[int] = mapped_column(Integer, default=0)
    no_hint_wins: Mapped[int] = mapped_column(Integer, default=0)
    country_target_wins: Mapped[int] = mapped_column(Integer, default=0)
    xp: Mapped[int] = mapped_column(Integer, default=0, index=True)
    level: Mapped[int] = mapped_column(Integer, default=1)
    # stored as of last_daily_date; readers apply the lazy reset against today's UTC date
    current_daily_streak: Mapped[int] = mapped_column(Integer, default=0)
    longest_daily_streak: Mapped[int] = mapped_column(Integer, default=0)
    last_daily_date: Mapped[date | None] = mapped_column(Date)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class follow(base_model):
    __tablename__ = "follow"

    follower_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    followee_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("follower_id <> followee_id", name="follow_not_self"),
        Index("follow_followee_idx", "followee_id"),
    )


class daily_completion(base_model):
    """One row per user per UTC date with a finished (won/lost) daily attempt: streaks, heatmap, today's finishers."""

    __tablename__ = "daily_completion"

    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    utc_date: Mapped[date] = mapped_column(Date, primary_key=True)
    attempt_id: Mapped[str] = mapped_column(String(36))
    status: Mapped[str] = mapped_column(String(16))
    score: Mapped[int] = mapped_column(Integer, default=0)
    hops: Mapped[int] = mapped_column(Integer, default=0)
    elapsed_ms: Mapped[int] = mapped_column(Integer, default=0)
    finished_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (Index("daily_completion_date_idx", "utc_date", "finished_at"),)


class race_result(base_model):
    """Every finished attempt (public history) plus the rewards it produced."""

    __tablename__ = "race_result"

    attempt_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"))
    mode: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16))
    score: Mapped[int] = mapped_column(Integer, default=0)
    hops: Mapped[int] = mapped_column(Integer, default=0)
    elapsed_ms: Mapped[int] = mapped_column(Integer, default=0)
    hints_used: Mapped[int] = mapped_column(Integer, default=0)
    utc_date: Mapped[date] = mapped_column(Date)
    start_title: Mapped[str] = mapped_column(String(512))
    target_title: Mapped[str] = mapped_column(String(512))
    route_titles: Mapped[list[str]] = mapped_column(json_doc, default=list)
    finished_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    xp_gained: Mapped[int] = mapped_column(Integer, default=0)
    rewards: Mapped[dict] = mapped_column(json_doc, default=dict)

    __table_args__ = (Index("race_result_user_idx", "user_id", "finished_at"),)


class user_achievement(base_model):
    __tablename__ = "user_achievement"

    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    achievement_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    unlocked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    progress: Mapped[int] = mapped_column(Integer, default=0)


class user_mission_progress(base_model):
    __tablename__ = "user_mission_progress"

    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"), primary_key=True)
    mission_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    # "YYYY-MM-DD" for daily missions, "YYYY-Www" (ISO week) for weekly ones
    period_key: Mapped[str] = mapped_column(String(10), primary_key=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    target: Mapped[int] = mapped_column(Integer, default=1)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class activity(base_model):
    __tablename__ = "activity"

    activity_id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("profile.user_id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(32))
    payload: Mapped[dict] = mapped_column(json_doc, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    __table_args__ = (Index("activity_user_idx", "user_id", "activity_id"),)


class processed_event(base_model):
    __tablename__ = "processed_event"

    event_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(40))
    occurred_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    processed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    outcome: Mapped[str] = mapped_column(String(16))


def create_schema(engine: Engine) -> None:
    base_model.metadata.create_all(engine)
