from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql://postgres:postgres@db:5432/pathfinder_ai"
    # LLM_MODEL: str = "openai/gpt-4o-mini"
    # LLM_API_KEY: str = ""
    # LLM_API_BASE: str | None = None
    # EMBEDDING_MODEL: str = "text-embedding-3-small"
    SEED_DATA_DIR: str = "/app/data"

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()