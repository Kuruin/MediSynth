"""Secret keys come from the environment (``apps/api/.env`` locally, Secret Manager hosted),
never from the code: GitHub push protection refuses a pushed key, even the local stack's."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from medisynth.settings import WorkerSettings

SOURCE = Path(__file__).resolve().parents[1] / "src"


def test_the_worker_needs_the_secret_key_from_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("MEDISYNTH_SUPABASE_SECRET_KEY", raising=False)

    with pytest.raises(ValidationError, match="supabase_secret_key"):
        WorkerSettings(_env_file=None)  # pyright: ignore[reportCallIssue]


def test_the_worker_reads_the_secret_key_from_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MEDISYNTH_SUPABASE_SECRET_KEY", "from-env")

    assert WorkerSettings(_env_file=None).supabase_secret_key == "from-env"  # pyright: ignore[reportCallIssue]


def test_no_supabase_key_is_written_in_the_source() -> None:
    offenders = [
        str(path.relative_to(SOURCE))
        for path in SOURCE.rglob("*.py")
        if "sb_secret_" in path.read_text(encoding="utf-8")
    ]

    assert offenders == []
