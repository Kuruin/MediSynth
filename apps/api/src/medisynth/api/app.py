from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from medisynth.api.jwt import JwksVerifier
from medisynth.api.problems import install_problem_handlers
from medisynth.db.session import Database, create_engine
from medisynth.settings import Settings


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        await app.state.db.dispose()

    app = FastAPI(title="MediSynth API", lifespan=lifespan)
    # Engines connect lazily, so building the app never touches the network.
    app.state.db = Database(create_engine(settings.database_url))
    app.state.verifier = JwksVerifier(settings.supabase_url)
    install_problem_handlers(app)

    @app.get("/health")
    async def health() -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"status": "ok"}

    return app
