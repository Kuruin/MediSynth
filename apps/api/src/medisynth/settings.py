from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# apps/api/fixtures/synthetic-reports: the committed samples and answer keys.
_DEFAULT_FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "synthetic-reports"


class Settings(BaseSettings):
    """API configuration, from ``MEDISYNTH_*`` environment variables (or ``apps/api/.env``)."""

    model_config = SettingsConfigDict(env_prefix="MEDISYNTH_", env_file=".env", extra="ignore")

    # Postgres as the `medisynth_api` role (no BYPASSRLS). postgresql+asyncpg://...
    database_url: str = (
        "postgresql+asyncpg://medisynth_api:medisynth-api-local@127.0.0.1:54322/postgres"
    )
    # Supabase project URL; JWTs are verified against its public signing keys (JWKS).
    supabase_url: str = "http://127.0.0.1:54321"
    # The project's publishable key, sent as `apikey` with Storage requests (which carry the
    # user's own token). The default is the local stack's fixed development key.
    supabase_publishable_key: str = "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH"
    # The project's secret key: used only to sign a short-lived URL for a photo the public
    # Emergency card shows (after `get_emergency_card` allowed it). Unset: no public photo.
    # Keep it in Secret Manager; locally, `npx supabase status` prints it (SECRET_KEY).
    supabase_secret_key: str | None = None
    # Browser origins of the web app, which calls the API directly (ADR 0003). JSON list in env:
    # MEDISYNTH_CORS_ORIGINS='["https://app.example"]'.
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    # Where links in emails point (the web app), without a trailing slash.
    web_url: str = "http://localhost:3000"
    # Transactional email (ADR 0007). Locally every email goes to the stack's Mailpit; SES or
    # Resend replace `MailpitSender` in `create_app` when they arrive.
    mailpit_url: str = "http://127.0.0.1:54324"
    email_from: str = "no-reply@medisynth.local"


class ExtractorSettings(BaseSettings):
    """Which extractor reads Uploads, from ``MEDISYNTH_*`` environment variables (or
    ``apps/api/.env``). Used by the worker and by the scoring script."""

    model_config = SettingsConfigDict(env_prefix="MEDISYNTH_", env_file=".env", extra="ignore")

    # Where FixtureExtractor finds its sample files and answer keys.
    extractor_fixtures: Path = _DEFAULT_FIXTURES
    # Which extractor reads Uploads (`extraction/factory.py`). "fixture" answers from the
    # committed answer keys and needs no network. "gemini" calls the Gemini API with a FREE AI
    # Studio key: FAKE REPORTS ONLY, never a real patient's report (Google may use free-tier
    # requests for training, and they are not processed in India). An India-region, no-training
    # provider (Vertex AI, Bedrock) is added here as a new value when real reports arrive.
    extractor: Literal["fixture", "gemini"] = "fixture"
    # Free Google AI Studio key (aistudio.google.com, "Get API key"). Only in `apps/api/.env`.
    gemini_api_key: SecretStr | None = None
    # Any model the key may call. Flash-Lite answers in seconds on the free tier; on 7 Dec 2026
    # "gemini-flash-latest" timed out (over 120 s) on a one-page PDF.
    gemini_model: str = "gemini-flash-lite-latest"
    # Must be set to true by hand, confirming this deployment only ever sees synthetic reports.
    # Without it the worker refuses to start with the "gemini" extractor.
    gemini_fake_reports_only: bool = False


class WorkerSettings(ExtractorSettings):
    """Worker configuration, from ``MEDISYNTH_*`` environment variables (or ``apps/api/.env``)."""

    model_config = SettingsConfigDict(env_prefix="MEDISYNTH_", env_file=".env", extra="ignore")

    # Postgres as the `medisynth_worker` role (no BYPASSRLS; its own grants and policies).
    worker_database_url: str = (
        "postgresql+asyncpg://medisynth_worker:medisynth-worker-local@127.0.0.1:54322/postgres"
    )
    supabase_url: str = "http://127.0.0.1:54321"
    # The project's secret key: the worker reads Upload files from Storage with it. Required, and
    # never written in code: locally `apps/api/.env` (see `.env.example`), hosted Secret Manager.
    supabase_secret_key: str

    @property
    def queue_conninfo(self) -> str:
        """The same database for procrastinate's psycopg connector (``postgresql://...``)."""
        return self.worker_database_url.replace("postgresql+asyncpg://", "postgresql://", 1)
