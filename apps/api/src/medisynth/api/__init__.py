"""HTTP API. Entry point: ``medisynth.api:app`` (e.g. ``uvicorn medisynth.api:app``)."""

from medisynth.api.app import create_app

# Building the app reads settings but opens no connections, so importing this is cheap.
app = create_app()

__all__ = ["app", "create_app"]
