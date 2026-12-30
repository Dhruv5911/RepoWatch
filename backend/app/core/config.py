"""Application configuration loaded from environment variables / .env.

Secrets (Gemini key, JWT secret, encryption key) are never hard-coded; they are
read from the environment only and never sent to the frontend.
"""
from functools import lru_cache
import os

from cryptography.fernet import Fernet
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_KNOWN_DEFAULT_SECRETS = {
    "dev-insecure-change-me",
    "dev-insecure-change-me-in-production-32b",
    "change-this-to-a-long-random-secret-key",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "RepoWatch"
    version: str = "1.0.0"
    environment: str = "development"
    log_level: str = "INFO"

    # Database: PostgreSQL in Docker; SQLite fallback keeps local dev zero-setup.
    database_url: str = "sqlite:///./repowatch.db"

    # Auth
    secret_key: str = Field(default="dev-insecure-change-me-in-production-32b", min_length=16)
    access_token_expire_minutes: int = 60 * 24
    # Fernet key for encrypting stored GitHub tokens. Derived from secret_key if empty.
    encryption_key: str = ""

    # Email OTP verification for new account registration
    require_email_otp: bool = True
    otp_expire_minutes: int = 10
    otp_resend_cooldown_seconds: int = 30
    otp_max_attempts: int = 5
    otp_allow_dev_preview: bool = True
    resend_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True
    email_from: str = "RepoWatch <noreply@repowatch.dev>"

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
    def email_delivery_configured(self) -> bool:
        return bool(
            self.resend_api_key.strip()
            or (self.smtp_host.strip() and self.smtp_user.strip() and self.smtp_password.strip())
        )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @model_validator(mode="after")
    def _validate_security_settings(self) -> "Settings":
        if self.database_url == "sqlite:///./repowatch.db":
            pg = (os.getenv("POSTGRES_URL") or os.getenv("POSTGRES_PRISMA_URL") or "").strip()
            if pg:
                self.database_url = pg
            elif os.getenv("VERCEL"):
                self.database_url = "sqlite:////tmp/repowatch.db"
        if self.database_url.startswith("postgres://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgres://"):]
        elif self.database_url.startswith("postgresql://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgresql://"):]
        if self.environment.lower() not in ("development", "dev", "test"):
            if len(self.secret_key) < 32 or self.secret_key in _KNOWN_DEFAULT_SECRETS:
                raise ValueError(
                    "SECRET_KEY must be set to a unique random value of at least 32 characters in non-development environments."
                )
        enc = self.encryption_key.strip()
        if enc:
            try:
                Fernet(enc.encode())
            except Exception as exc:
                raise ValueError(f"ENCRYPTION_KEY is not a valid Fernet key: {exc}") from exc
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
