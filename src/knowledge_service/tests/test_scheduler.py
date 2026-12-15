import asyncio
from datetime import timedelta

from app.challenge.challenge_generator import generated_challenge
from app.scheduler import pregenerate_themes
from app.wiki.article_service import today_utc


class fake_generator:
    def __init__(self, failing: set[str] = frozenset()):
        self.calls: list[tuple] = []
        self.failing = failing

    def generate(self, seed, min_hops, max_hops, utc_date, theme):
        self.calls.append((seed, min_hops, max_hops, utc_date, theme))
        if theme in self.failing:
            raise RuntimeError("wikipedia throttled")
        return generated_challenge("A", "B", 2, ["A", "C", "B"], "wikidata", theme)


def test_pregenerates_tomorrows_five_themes_sequentially():
    generator = fake_generator()
    done = asyncio.run(pregenerate_themes(generator, 0))
    tomorrow = today_utc() + timedelta(days=1)
    assert done == ["general", "video_games", "pop_culture", "science_nature", "history_geography"]
    assert [call[4] for call in generator.calls] == done
    assert all(call[:4] == (tomorrow.isoformat(), 2, 4, tomorrow) for call in generator.calls)


def test_a_failing_theme_does_not_stop_the_others():
    generator = fake_generator(failing={"pop_culture"})
    done = asyncio.run(pregenerate_themes(generator, 0))
    assert "pop_culture" not in done and len(done) == 4 and len(generator.calls) == 5


def test_pregeneration_due():
    from datetime import datetime, timezone

    from app.scheduler import pregeneration_due

    assert pregeneration_due(datetime(2026, 12, 2, 22, 30, tzinfo=timezone.utc), 22, 30)
    assert pregeneration_due(datetime(2026, 12, 2, 23, 59, tzinfo=timezone.utc), 22, 30)
    assert not pregeneration_due(datetime(2026, 12, 2, 22, 29, tzinfo=timezone.utc), 22, 30)
    assert not pregeneration_due(datetime(2026, 12, 2, 3, 0, tzinfo=timezone.utc), 22, 30)


def test_startup_after_pregeneration_time_schedules_a_catch_up(articles):
    from datetime import datetime, timezone

    from app.scheduler import build_scheduler

    late = build_scheduler(articles, 3, 0, 5, fake_generator(), 22, 30, 0, now=datetime(2026, 12, 2, 23, 0, tzinfo=timezone.utc))
    assert late.get_job("daily_challenge_pregeneration_startup") is not None
    early = build_scheduler(articles, 3, 0, 5, fake_generator(), 22, 30, 0, now=datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc))
    assert early.get_job("daily_challenge_pregeneration_startup") is None
    disabled = build_scheduler(articles, 3, 0, 5, None, 22, 30, 0, now=datetime(2026, 12, 2, 23, 0, tzinfo=timezone.utc))
    assert disabled.get_job("daily_challenge_pregeneration_startup") is None


def test_missing_daily_themes_only_counts_live_rows(articles):
    from datetime import date

    from app.challenge.challenge_generator import challenge_generator
    from app.db import session_scope
    from app.models import generated_challenge_model
    from app.scheduler import missing_daily_themes

    generator = challenge_generator(articles)
    tomorrow = date(2026, 12, 3)
    with session_scope() as session:
        for theme, source in (("general", "wikidata"), ("video_games", "seed")):
            session.add(generated_challenge_model(
                cache_key=generator.cache_key(tomorrow.isoformat(), 2, 4, theme), seed=tomorrow.isoformat(),
                start_title="A", target_title="B", shortest_path=["A", "C", "B"], shortest_hops=2, source=source))
    assert missing_daily_themes(generator, tomorrow) == ("video_games", "pop_culture", "science_nature", "history_geography")


def test_catch_up_job_generates_only_missing_themes(articles, monkeypatch):
    from datetime import datetime, timezone

    import app.scheduler as scheduler_module

    monkeypatch.setattr(scheduler_module, "missing_daily_themes", lambda _generator, _day: ("pop_culture",))
    generator = fake_generator()
    scheduler = scheduler_module.build_scheduler(articles, 3, 0, 5, generator, 22, 30, 0,
                                                 now=datetime(2026, 12, 2, 23, 0, tzinfo=timezone.utc))
    job = scheduler.get_job("daily_challenge_pregeneration_startup")
    asyncio.run(job.func())
    assert [call[4] for call in generator.calls] == ["pop_culture"]
