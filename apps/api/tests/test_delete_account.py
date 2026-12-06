"""Deleting an account (spec #23 story 27, §8): ``DELETE /me`` logs ``account.delete``, ends
every Access grant, Share link, invite and Emergency card token at once, and queues
``delete_account``. The job removes every Storage object, then the rows, then the auth user:
only Access log rows are left."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any
from uuid import UUID

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.extraction import FixtureExtractor
from medisynth.worker import run_worker
from medisynth.worker.deletion import DeletionFailed
from tests.harness import Actor, Harness
from tests.test_access_requests import DOCTOR_PROFILE
from tests.test_emergency_card import COMPLETE
from tests.test_emergency_public import PNG
from tests.test_invites import _token as invite_token  # pyright: ignore[reportPrivateUsage]
from tests.test_processing import FIXTURES
from tests.test_uploads import onboard_with_consent, upload_file


@dataclass(frozen=True)
class Account:
    patient: Actor
    doctor: Actor
    """Holds an active Access grant from the Patient."""
    invited: Actor
    """A Doctor with an open invite from the Patient."""
    card_token: str
    share_token: str
    invite_token: str


async def _granted(client: AsyncClient, doctor: Actor, patient: Actor) -> None:
    medical_id = (await client.get("/me", headers=patient.headers)).json()["patient"]["medical_id"]
    asked = await client.post(
        "/access-requests", json={"medical_id": medical_id}, headers=doctor.headers
    )
    assert asked.status_code == 201
    approved = await client.post(
        f"/access-requests/{asked.json()['id']}/approve", headers=patient.headers
    )
    assert approved.status_code == 200


async def _active_card_with_photo(client: AsyncClient, patient: Actor) -> str:
    saved = await client.put(
        "/emergency-card", json={**COMPLETE, "photo_visible": True}, headers=patient.headers
    )
    assert saved.status_code == 200
    activated = await client.post("/emergency-card/activate", headers=patient.headers)
    assert activated.status_code == 200
    upload_url = (await client.post("/emergency-card/photo", headers=patient.headers)).json()[
        "upload_url"
    ]
    async with httpx.AsyncClient() as http:
        put = await http.put(upload_url, content=PNG, headers={"Content-Type": "image/png"})
        assert put.is_success
    return activated.json()["qr_token"]


async def _invite_token(
    client: AsyncClient, harness: Harness, patient: Actor, doctor: Actor
) -> str:
    invited = await client.post("/invites", json={"email": doctor.email}, headers=patient.headers)
    assert invited.status_code == 201
    return await invite_token(harness, doctor.email)


async def _share_token(client: AsyncClient, patient: Actor) -> str:
    created = await client.post("/share-links", json={}, headers=patient.headers)
    assert created.status_code == 201
    return created.json()["token"]


async def _corrected_and_deleted_finding(client: AsyncClient, patient: Actor) -> None:
    timeline = (await client.get("/timeline", headers=patient.headers)).json()
    first, second = timeline["reports"][0]["findings"][:2]
    field = "value_as_printed" if first["kind"] == "test" else "dose"
    corrected = await client.patch(
        f"/findings/{first['id']}", json={field: "corrected"}, headers=patient.headers
    )
    assert corrected.status_code == 200
    deleted = await client.delete(f"/findings/{second['id']}", headers=patient.headers)
    assert deleted.status_code == 204


@pytest.fixture
async def account(harness: Harness, client: AsyncClient) -> AsyncGenerator[Account]:
    """A Patient with a processed Upload (one Finding corrected, one deleted), an active
    Emergency card with a photo, an Access grant to one Doctor, an open invite to another and a
    Share link."""
    patient = await harness.create_user("delete_account_patient")
    doctor = await harness.create_user("delete_account_doctor")
    invited = await harness.create_user("delete_account_invited")
    try:
        await onboard_with_consent(client, patient)
        for d in (doctor, invited):
            onboarded = await client.post("/onboarding", json=DOCTOR_PROFILE, headers=d.headers)
            assert onboarded.status_code == 201
        await upload_file(client, patient, (FIXTURES / "S018.pdf").read_bytes())
        await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))
        await _corrected_and_deleted_finding(client, patient)
        await _granted(client, doctor, patient)
        yield Account(
            patient=patient,
            doctor=doctor,
            invited=invited,
            card_token=await _active_card_with_photo(client, patient),
            share_token=await _share_token(client, patient),
            invite_token=await _invite_token(client, harness, patient, invited),
        )
    finally:
        for actor in (patient, doctor, invited):
            await harness.delete_user(actor)


async def _leftovers(harness: Harness, user_id: str) -> dict[str, int]:
    """Every row naming the user in any ``public`` table but the Access log (any uuid column,
    so tables added later are covered too), their Storage objects and their auth user, counted
    as ``postgres``."""
    async with harness.admin_engine.connect() as conn:
        columns = await conn.execute(
            text(
                "select table_name, column_name from information_schema.columns"
                " where table_schema = 'public' and data_type = 'uuid'"
                " and table_name <> 'access_log'"
                " and table_name in (select table_name from information_schema.tables"
                "   where table_schema = 'public' and table_type = 'BASE TABLE')"
            )
        )
        left: dict[str, int] = {}
        for table, column in columns.all():
            count = await conn.scalar(
                # Names come from the catalogue, not from input.
                text(f'select count(*) from public."{table}" where "{column}" = :id'),  # noqa: S608
                {"id": UUID(user_id)},
            )
            if count:
                left[f"{table}.{column}"] = count
        objects = await conn.scalar(
            text("select count(*) from storage.objects where name like :prefix"),
            {"prefix": f"{user_id}/%"},
        )
        if objects:
            left["storage.objects"] = objects
        users = await conn.scalar(
            text("select count(*) from auth.users where id = :id"), {"id": UUID(user_id)}
        )
        if users:
            left["auth.users"] = users
        return left


async def _logged(harness: Harness, user_id: str) -> list[tuple[str, str | None]]:
    """The Patient's Access log (read as ``postgres``: the account may be gone)."""
    async with harness.admin_engine.connect() as conn:
        rows = await conn.execute(
            text(
                "select action, target_type from public.access_log"
                " where patient_id = :id order by at, id"
            ),
            {"id": UUID(user_id)},
        )
        return [(r.action, r.target_type) for r in rows]


async def _account_jobs(harness: Harness, user_id: str) -> list[tuple[str, dict[str, Any]]]:
    async with harness.admin_engine.connect() as conn:
        rows = await conn.execute(
            text(
                "select task_name, args from procrastinate.procrastinate_jobs"
                " where task_name = 'delete_account' and args->>'user_id' = :id"
            ),
            {"id": user_id},
        )
        return [(r.task_name, r.args) for r in rows]


async def test_deleting_leaves_only_access_log_rows_and_no_storage_objects(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    uid = str(account.patient.user_id)
    before = await _leftovers(harness, uid)
    assert before["uploads.patient_id"] == 1
    assert before["findings.patient_id"] > 0
    assert before["finding_corrections.patient_id"] == 1
    assert before["storage.objects"] == 2  # the Upload's file and the Emergency card photo
    assert before["access_grants.patient_id"] == 1
    assert before["doctor_invites.patient_id"] == 1
    assert before["share_links.patient_id"] == 1

    deleted = await client.delete("/me", headers=account.patient.headers)
    assert deleted.status_code == 202
    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))

    assert await _leftovers(harness, uid) == {}
    logged = await _logged(harness, uid)
    assert logged.count(("account.delete", "account")) == 1
    assert len(logged) > 1  # the rows from before the deletion are kept too


async def test_deleting_queues_the_job_with_the_user_id_only_and_logs_first(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    uid = str(account.patient.user_id)

    deleted = await client.delete("/me", headers=account.patient.headers)

    assert deleted.status_code == 202
    assert await _account_jobs(harness, uid) == [("delete_account", {"user_id": uid})]
    assert (await _logged(harness, uid))[-1] == ("account.delete", "account")


async def test_access_ends_immediately_before_the_job_runs(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    patients = await client.get("/doctor/patients", headers=account.doctor.headers)
    assert [p["patient_id"] for p in patients.json()] == [account.patient.user_id]
    card = await client.get(f"/public/emergency/{account.card_token}")
    assert card.status_code == 200
    shared = await client.get(f"/public/share/{account.share_token}")
    assert shared.status_code == 200

    await client.delete("/me", headers=account.patient.headers)

    patients = await client.get("/doctor/patients", headers=account.doctor.headers)
    assert patients.json() == []
    async with harness.session_as(account.doctor) as s:
        granted = await s.scalar(
            text("select public.has_active_grant(:p)"), {"p": UUID(account.patient.user_id)}
        )
    assert granted is False
    card = await client.get(f"/public/emergency/{account.card_token}")
    assert card.status_code == 404
    shared = await client.get(f"/public/share/{account.share_token}")
    assert shared.status_code == 404
    accepted = await client.post(
        f"/invites/{account.invite_token}/accept", headers=account.invited.headers
    )
    assert accepted.status_code == 404
    timeline = await client.get("/timeline", headers=account.patient.headers)
    assert timeline.status_code == 403


async def test_asking_again_is_accepted_and_logged_once(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    uid = str(account.patient.user_id)

    first = await client.delete("/me", headers=account.patient.headers)
    second = await client.delete("/me", headers=account.patient.headers)

    assert (first.status_code, second.status_code) == (202, 202)
    assert (await _logged(harness, uid)).count(("account.delete", "account")) == 1
    assert len(await _account_jobs(harness, uid)) == 1


async def test_the_account_cannot_be_set_up_again_while_it_is_being_deleted(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    await client.delete("/me", headers=account.patient.headers)

    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(account.patient) as s:
            await s.execute(
                text("insert into public.profiles (user_id, role) values (:id, 'patient')"),
                {"id": UUID(account.patient.user_id)},
            )


def _refusing_storage(request: httpx.Request) -> httpx.Response:
    return httpx.Response(503)


async def test_a_failed_step_is_retried_and_the_deletion_is_logged_once(
    client: AsyncClient, harness: Harness, account: Account
) -> None:
    uid = str(account.patient.user_id)
    await client.delete("/me", headers=account.patient.headers)

    async with harness.deleter(transport=httpx.MockTransport(_refusing_storage)) as failing:
        with pytest.raises(DeletionFailed):
            await failing.delete_account(UUID(uid))

    left = await _leftovers(harness, uid)
    assert (left["storage.objects"], left["auth.users"]) == (2, 1)

    async with harness.deleter() as deleter:
        await deleter.delete_account(UUID(uid))
        await deleter.delete_account(UUID(uid))  # a rerun after success does nothing

    assert await _leftovers(harness, uid) == {}
    assert (await _logged(harness, uid)).count(("account.delete", "account")) == 1


async def test_only_a_patient_account_can_be_deleted_here(
    client: AsyncClient, account: Account
) -> None:
    refused = await client.delete("/me", headers=account.doctor.headers)

    assert refused.status_code == 403
    assert refused.json()["type"] == "https://medisynth.app/problems/wrong-role"
    patients = await client.get("/doctor/patients", headers=account.doctor.headers)
    assert [p["patient_id"] for p in patients.json()] == [account.patient.user_id]
