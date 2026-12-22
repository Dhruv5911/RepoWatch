"""Application configuration loaded from environment variables / .env.

Secrets (Gemini key, JWT secret, encryption key) are never hard-coded; they are
read from the environment only and never sent to the frontend.
"""
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "RepoWatch"
    version: str = "1.0.0"
    environment: str = "development"
    log_level: str = "INFO"

    # Database: PostgreSQL in Docker; SQLite fallback keeps local dev zero-setup.
    database_url: str = "sqlite:///./repowatch.db"

    # Auth
    secret_key: str = Field(default="dev-insecure-change-me", min_length=16)
    access_token_expire_minutes: int = 60 * 24
    # Fernet key for encrypting stored GitHub tokens. Derived from secret_key if empty.
    encryption_key: str = ""

    # AI
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash"
    gemini_fallback_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-001"
    llm_timeout_seconds: int = 120

    # GitHub
    github_api_url: str = "https://api.github.com"
    github_token: str = ""  # optional server token to raise public rate limits

    # Analysis limits (protect the server and the LLM budget)
    max_repo_size_kb: int = 200_000
    max_file_size_bytes: int = 150_000
    max_files_per_analysis: int = 60
    max_total_bytes: int = 2_500_000
    max_ai_files: int = 25
    max_ai_chars_per_batch: int = 60_000

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    @property
    def ai_enabled(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
