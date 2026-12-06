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
    # The project's publishable key, sent as `apikey` with Storage calls (the hosted gateway
    # wants one; local Storage doesn't). Storage calls still run as the user's own token.
    supabase_publishable_key: str | None = None
    # Browser origins of the web app, which calls the API directly (ADR 0003). JSON list in env:
    # MEDISYNTH_CORS_ORIGINS='["https://app.example"]'.
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
