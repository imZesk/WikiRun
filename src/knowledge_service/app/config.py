"""Service configuration loaded from environment variables (UPPER_SNAKE_CASE)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

default_db_url = "postgresql://wikirun:wikirun_dev_password@localhost:5432/knowledge_db"
default_user_agent = "WikiRunStudentProject/1.0 (https://github.com/imzesk; educational project) httpx"


class settings_model(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    knowledge_db_url: str = default_db_url
    log_level: str = "INFO"

    # DeepSeek (OpenAI-compatible) hints
    deepseek_api_key: str = ""
    llm_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-flash"
    llm_timeout_s: float = 8.0
    # arena WikiBot: one link choice per call (deepseek-flash reasons first, so the call needs a generous budget).
    # Measured 3-10 s per choice on big articles; game_service counts this time inside the bot's think time.
    arena_bot_llm_timeout_s: float = 12.0
    arena_bot_max_tokens: int = 2048

    # Wikipedia
    wiki_lang: str = "en"
    wikipedia_user_agent: str = default_user_agent
    # empty = https://{wiki_lang}.wikipedia.org; override only to test outages or use a proxy
    wikipedia_api_base_url: str = ""
    wikipedia_timeout_s: float = 15.0
    wikipedia_max_retries: int = 3
    article_retention_days: int = 14
    redirect_ttl_hours: int = 72
    summary_ttl_hours: int = 72

    # challenge generation
    generate_timeout_s: float = 20.0
    generate_request_budget: int = 60
    generate_max_pair_attempts: int = 6
    # practice seeds pick a random verified pair (no Wikipedia traffic) unless this is enabled
    practice_live_generation: bool = False
    # tomorrow's daily challenge (seed = "YYYY-MM-DD") is generated ahead of time with a generous budget
    pregenerate_daily_enabled: bool = True
    pregenerate_hour: int = 22
    pregenerate_minute: int = 30
    # tomorrow's five themed dailies are generated one after the other, this many seconds apart
    pregenerate_theme_gap_s: float = 180.0

    # Wikidata candidate-pool importer / scheduler
    import_schedule_enabled: bool = True
    import_cron_hour: int = 3
    import_cron_minute: int = 15
    wikidata_sparql_url: str = "https://query.wikidata.org/sparql"
    wikidata_user_agent: str = default_user_agent
    candidate_min_sitelinks: int = 50
    import_min_candidates: int = 150
    retained_snapshots: int = 3

    seed_enabled: bool = True


@lru_cache
def get_settings() -> settings_model:
    return settings_model()


def to_sqlalchemy_url(raw_url: str) -> str:
    """Accept plain postgresql:// URLs (shared .env format) and select the psycopg 3 driver."""
    if raw_url.startswith("postgres://"):
        raw_url = "postgresql://" + raw_url[len("postgres://"):]
    if raw_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + raw_url[len("postgresql://"):]
    return raw_url
