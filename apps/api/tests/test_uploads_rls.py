"""RLS on ``uploads`` and the Storage policies on the ``uploads`` bucket (spec #23 §6.6),
checked through the API's own per-request session and through Storage with each user's own
token, the way the browser reaches it."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.api import create_app
from medisynth.storage import Storage, StorageRefused
from tests.harness import Actor, Actors, Harness, LocalSupabase
from tests.test_uploads import PDF, declare, onboard_with_consent, upload_file


@dataclass(frozen=True)
class Uploaded:
    actor: Actor
    upload: dict[str, Any]
    """A queued Upload whose file is in Storage."""
    waiting: dict[str, Any]
    """An Upload still awaiting its file."""

    @property
    def prefix(self) -> str:
        return f"{self.actor.user_id}/"


@dataclass(frozen=True)
class TwoPatients:
    a: Uploaded
    b: Uploaded


@pytest.fixture(scope="module")
async def patients(harness: Harness, local_supabase: LocalSupabase) -> AsyncGenerator[TwoPatients]:
    app = create_app(local_supabase.api_settings())
    a = await harness.create_user("uploads_rls_a")
    b = await harness.create_user("uploads_rls_b")
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            made: list[Uploaded] = []
            for actor in (a, b):
                await onboard_with_consent(c, actor)
                upload = await upload_file(c, actor, PDF)
                waiting = await c.post(
                    "/uploads", json=declare(b"%PDF waiting"), headers=actor.headers
                )
                made.append(Uploaded(actor, upload, waiting.json()["upload"]))
        yield TwoPatients(*made)
    finally:
        await harness.delete_user(a)
        await harness.delete_user(b)


@pytest.fixture
async def storage(local_supabase: LocalSupabase) -> AsyncGenerator[Storage]:
    s = Storage(local_supabase.api_url, local_supabase.publishable_key)
    yield s
    await s.close()


def _path(owner: Uploaded, upload: dict[str, Any]) -> str:
    return f"{owner.actor.user_id}/{upload['id']}"


async def _upload_ids(harness: Harness, actor: Actor) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text("select id::text from public.uploads"))
        return set(rows.scalars().all())


async def _object_names(harness: Harness, actor: Actor) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(
            text("select name from storage.objects where bucket_id = 'uploads'")
        )
        return set(rows.scalars().all())


# uploads


async def test_a_patient_sees_only_their_own_uploads(
    harness: Harness, patients: TwoPatients
) -> None:
    for own in (patients.a, patients.b):
        assert await _upload_ids(harness, own.actor) == {own.upload["id"], own.waiting["id"]}


async def test_a_doctor_sees_no_uploads(
    harness: Harness, actors: Actors, patients: TwoPatients
) -> None:
    assert await _upload_ids(harness, actors.doctor) == set()


async def test_a_patient_cannot_create_an_upload_for_someone_else(
    harness: Harness, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a.actor) as session:
            await session.execute(
                text(
                    "insert into public.uploads (patient_id, sha256, mime_type, size_bytes)"
                    " values (:b, repeat('a', 64), 'application/pdf', 10)"
                ),
                {"b": patients.b.actor.user_id},
            )


async def test_a_user_without_consent_cannot_create_an_upload(
    harness: Harness, actors: Actors
) -> None:
    """The session-scoped actors have no profile, so no consent either."""
    with pytest.raises(DBAPIError, match=r"row-level security|foreign key"):
        async with harness.session_as(actors.doctor) as session:
            await session.execute(
                text(
                    "insert into public.uploads (patient_id, sha256, mime_type, size_bytes)"
                    " values (:me, repeat('a', 64), 'application/pdf', 10)"
                ),
                {"me": actors.doctor.user_id},
            )


@pytest.mark.parametrize(
    "statement",
    [
        "update public.uploads set status = 'processed'",
        "update public.uploads set sha256 = repeat('b', 64)",
        "delete from public.uploads",
        "insert into public.uploads (patient_id, sha256, mime_type, size_bytes, status)"
        " values (auth.uid(), repeat('c', 64), 'application/pdf', 10, 'processed')",
    ],
)
async def test_a_patient_cannot_set_statuses_or_change_uploads_directly(
    harness: Harness, patients: TwoPatients, statement: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a.actor) as session:
            await session.execute(text(statement))


async def test_a_patient_cannot_complete_someone_elses_upload(
    harness: Harness, patients: TwoPatients
) -> None:
    async with harness.session_as(patients.a.actor) as session:
        result = await session.scalar(
            text("select public.complete_upload(:id)"), {"id": patients.b.waiting["id"]}
        )
    assert result is None
    assert await _upload_ids(harness, patients.b.actor) >= {patients.b.waiting["id"]}
    async with harness.session_as(patients.b.actor) as session:
        status = await session.scalar(
            text("select status from public.uploads where id = :id"),
            {"id": patients.b.waiting["id"]},
        )
    assert status == "awaiting_file"


# Storage


async def test_a_patient_sees_only_their_own_files(harness: Harness, patients: TwoPatients) -> None:
    for own in (patients.a, patients.b):
        assert await _object_names(harness, own.actor) == {_path(own, own.upload)}


async def test_a_patient_cannot_get_an_upload_url_under_someone_elses_prefix(
    storage: Storage, patients: TwoPatients
) -> None:
    token = patients.a.actor.access_token
    assert token is not None
    for path in (_path(patients.b, patients.b.waiting), f"{patients.b.prefix}anything.pdf"):
        with pytest.raises(StorageRefused):
            await storage.sign_upload("uploads", path, token)


async def test_a_patient_can_only_upload_the_file_of_an_upload_awaiting_it(
    storage: Storage, patients: TwoPatients
) -> None:
    token = patients.a.actor.access_token
    assert token is not None

    await storage.sign_upload("uploads", _path(patients.a, patients.a.waiting), token)
    with pytest.raises(StorageRefused):
        await storage.sign_upload("uploads", f"{patients.a.prefix}stray.pdf", token)
    with pytest.raises(StorageRefused):  # queued: its file can't be swapped
        await storage.sign_upload(
            "uploads", _path(patients.a, patients.a.upload), token, upsert=True
        )


async def test_a_patient_cannot_write_under_someone_elses_prefix(
    harness: Harness, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a.actor) as session:
            await session.execute(
                text("insert into storage.objects (bucket_id, name) values ('uploads', :name)"),
                {"name": _path(patients.b, patients.b.waiting)},
            )


async def test_a_doctor_sees_no_files(
    harness: Harness, actors: Actors, patients: TwoPatients
) -> None:
    assert await _object_names(harness, actors.doctor) == set()


# anon


async def test_anon_reads_no_uploads(harness: Harness, actors: Actors) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(text("select * from public.uploads"))


async def test_anon_cannot_complete_an_upload(
    harness: Harness, actors: Actors, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(
                text("select public.complete_upload(:id)"), {"id": patients.a.waiting["id"]}
            )


async def test_anon_sees_no_files(harness: Harness, actors: Actors, patients: TwoPatients) -> None:
    assert await _object_names(harness, actors.anon) == set()


async def test_anon_cannot_get_an_upload_url(
    storage: Storage, local_supabase: LocalSupabase, patients: TwoPatients
) -> None:
    with pytest.raises(StorageRefused):
        await storage.sign_upload(
            "uploads", _path(patients.a, patients.a.waiting), local_supabase.publishable_key
        )
