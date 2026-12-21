import logging
import secrets
from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("pathfinder.config")

_DEFAULT_DATA_DIR = str(Path(__file__).resolve().parents[2] / "data")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
        case_sensitive=True,
    )

    DATABASE_URL: str = "postgresql://postgres:postgres@db:5432/pathfinder_ai"
    LLM_MODEL: str = "openai/gpt-4o-mini"
    LLM_API_KEY: str = ""
    LLM_API_BASE: str | None = None
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    SEED_DATA_DIR: str = _DEFAULT_DATA_DIR

    # Security & Auth
    SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # CORS & Environment
    FRONTEND_URL: str = "http://localhost:3000"
    ALLOWED_ORIGINS: str = ""
    ENVIRONMENT: str = "development"

    # Rate Limiting
    RATE_LIMIT_ENABLED: bool = True
    LOGIN_RATE_LIMIT: str = "10/minute"
    AI_RATE_LIMIT: str = "20/minute"

    @model_validator(mode="after")
    def _validate_security(self) -> "Settings":
        env = (self.ENVIRONMENT or "development").strip().lower()
        self.ENVIRONMENT = env

        if env == "production":
            if not self.SECRET_KEY or len(self.SECRET_KEY) < 32:
                raise ValueError(
                    "SECRET_KEY must be set and at least 32 characters long in production."
                )
            origins = self.cors_origins
            if not origins or "*" in origins:
                raise ValueError(
                    "ALLOWED_ORIGINS / FRONTEND_URL must specify explicit origins (no '*') in production."
                )
        elif not self.SECRET_KEY:
            self.SECRET_KEY = secrets.token_urlsafe(48)
            logger.warning(
                "SECRET_KEY is not set; generated ephemeral key for %s environment.",
                env,
            )

        if self.ACCESS_TOKEN_EXPIRE_MINUTES < 1:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be >= 1.")
        if self.REFRESH_TOKEN_EXPIRE_DAYS < 1:
            raise ValueError("REFRESH_TOKEN_EXPIRE_DAYS must be >= 1.")
        return self

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def cors_origins(self) -> list[str]:
        raw: list[str] = []
        if self.ALLOWED_ORIGINS:
            raw.extend(origin.strip().rstrip("/") for origin in self.ALLOWED_ORIGINS.split(","))
        if self.FRONTEND_URL:
            raw.append(self.FRONTEND_URL.strip().rstrip("/"))

        deduped: list[str] = []
        for origin in raw:
            if not origin:
                continue
            if self.ENVIRONMENT == "production" and origin == "*":
                continue
            if origin not in deduped:
                deduped.append(origin)
        return deduped


settings = Settings()
