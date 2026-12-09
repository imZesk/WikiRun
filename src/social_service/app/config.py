"""Service configuration loaded from environment variables (UPPER_SNAKE_CASE)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

default_db_url = "postgresql://wikirun:wikirun_dev_password@localhost:5432/social_db"


class settings_model(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    social_db_url: str = default_db_url
    log_level: str = "INFO"
    # named Docker volume mounted here; avatars/banners are stored flat as <a|b>_<32 hex>.webp
    media_dir: str = "/data/media"
    max_upload_bytes: int = 3 * 1024 * 1024
    # decoded-pixel ceiling (decompression-bomb guard)
    max_image_pixels: int = 40_000_000
    # comma separated, case-insensitive; these nicknames get the verified badge
    verified_nicknames: str = "marco"
    # shared secret for every /internal/* route except health and media (empty = disabled, dev/tests only)
    internal_api_token: str = ""
    # admin routes (/internal/admin/*) need X-Admin-Token == this; empty = admin routes disabled
    social_admin_token: str = ""

    def verified_set(self) -> set[str]:
        return {name.strip().lower() for name in self.verified_nicknames.split(",") if name.strip()}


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
