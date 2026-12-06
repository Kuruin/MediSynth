from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """API configuration, from ``MEDISYNTH_*`` environment variables (or ``apps/api/.env``)."""

    model_config = SettingsConfigDict(env_prefix="MEDISYNTH_", env_file=".env", extra="ignore")

    # Postgres as the `medisynth_api` role (no BYPASSRLS). postgresql+asyncpg://...
    database_url: str = (
        "postgresql+asyncpg://medisynth_api:medisynth-api-local@127.0.0.1:54322/postgres"
    )
    # Supabase project URL; JWTs are verified against its public signing keys (JWKS).
    supabase_url: str = "http://127.0.0.1:54321"
