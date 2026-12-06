from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from medisynth.api import (
    access,
    access_log,
    consent,
    doctor_record,
    emergency_card,
    emergency_public,
    findings,
    invites,
    me,
    share_links,
    timeline,
    uploads,
)
from medisynth.api.jwt import JwksVerifier
from medisynth.api.problems import install_problem_handlers
from medisynth.db.session import Database, create_engine
from medisynth.email import EmailSender, MailpitSender
from medisynth.settings import Settings
from medisynth.storage import Storage


def create_app(
    settings: Settings | None = None,
    *,
    verifier: JwksVerifier | None = None,
    mailer: EmailSender | None = None,
) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        await app.state.db.dispose()
        await app.state.storage.close()
        await app.state.mailer.close()

    app = FastAPI(title="MediSynth API", lifespan=lifespan)
    # Engines connect lazily, so building the app never touches the network.
    app.state.db = Database(create_engine(settings.database_url))
    app.state.storage = Storage(
        settings.supabase_url,
        settings.supabase_publishable_key,
        secret_key=settings.supabase_secret_key,
    )
    app.state.verifier = verifier or JwksVerifier(settings.supabase_url)
    app.state.mailer = mailer or MailpitSender(settings.mailpit_url, settings.email_from)
    app.state.web_url = settings.web_url.rstrip("/")
    install_problem_handlers(app)
    # Bearer tokens, not cookies: no credentials mode needed.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.include_router(me.router)
    app.include_router(consent.router)
    app.include_router(uploads.router)
    app.include_router(timeline.router)
    app.include_router(findings.router)
    app.include_router(emergency_card.router)
    app.include_router(emergency_public.router)
    app.include_router(access.doctor_router)
    app.include_router(access.patient_router)
    app.include_router(doctor_record.router)
    app.include_router(access_log.router)
    app.include_router(invites.patient_router)
    app.include_router(invites.doctor_router)
    app.include_router(share_links.patient_router)
    app.include_router(share_links.public_router)

    @app.get("/health")
    async def health() -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"status": "ok"}

    return app
