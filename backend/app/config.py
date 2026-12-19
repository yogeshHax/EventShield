"""Application settings loaded from environment variables."""
from __future__ import annotations

import secrets
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

_EPHEMERAL_DEMO_PASSWORD = secrets.token_urlsafe(18)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_prefix="EVENTSHIELD_",
        extra="ignore",
    )

    env: str = "development"  # "development" | "production" | "test"
    secret_key: str = "dev-only-insecure-secret-change-in-production"
    database_url: str = "sqlite:///./eventshield.db"
    access_token_expire_minutes: int = 1440
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    seed_demo: bool = True
    demo_password: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    upload_dir: str = "./uploads"
    rate_limit_enabled: bool = True
    auth_rate_limit_per_minute: int = 30

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_default_secret(self) -> bool:
        return self.secret_key.startswith("dev-only") or len(self.secret_key) < 32

    @property
    def is_production(self) -> bool:
        return self.env.strip().lower() == "production"

    @property
    def ai_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())

    def effective_demo_password(self) -> str:
        """Return the configured demo password or an ephemeral per-process secret."""
        if self.demo_password:
            return self.demo_password
        return _EPHEMERAL_DEMO_PASSWORD


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
