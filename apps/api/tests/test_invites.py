"""Doctor invites (spec #23 story 17, §6.3; ticket #45): a Patient invites a Doctor by email with
a duration; the Doctor follows the emailed link, signs in as a Doctor and accepts, which creates
an Access grant. Driven through the HTTP API, with the email read from the stack's Mailpit."""

import re
from collections.abc import AsyncGenerator, Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from medisynth.api import create_app
from medisynth.email import EmailMessage, EmailNotSent
from tests.harness import Actor, Harness, LocalSupabase
from tests.test_access_requests import DOCTOR_PROFILE, PATIENT_PROFILE, _consent, _onboard
from tests.test_consent import publish_new_terms  # noqa: F401 - fixture

PROBLEMS = "https://medisynth.app/problems"
INVITE_LINK = re.compile(r"http://localhost:3000/invite/([A-Za-z0-9_-]{43})\b")


@dataclass(frozen=True)
class People:
    doctor: Actor
    other_doctor: Actor
    patient: Actor
    other_patient: Actor
    medical_id: str


@pytest.fixture
async def people(harness: Harness, client: AsyncClient) -> AsyncGenerator[People]:
    names = ("inv_doctor", "inv_doctor_b", "inv_patient", "inv_patient_b")
    actors = [await harness.create_user(n) for n in names]
    try:
        doctor, other_doctor, patient, other_patient = actors
        await _onboard(client, doctor, DOCTOR_PROFILE)
        await _onboard(client, other_doctor, {**DOCTOR_PROFILE, "full_name": "Dr Anil Rao"})
        me = await _onboard(client, patient, PATIENT_PROFILE)
        await _onboard(client, other_patient, PATIENT_PROFILE)
        await _consent(client, patient)
        await _consent(client, other_patient)
        yield People(doctor, other_doctor, patient, other_patient, me["patient"]["medical_id"])
    finally:
        for actor in actors:
            await harness.delete_user(actor)


def _days_from_now(iso: str) -> float:
    return (datetime.fromisoformat(iso) - datetime.now(UTC)).total_seconds() / 86400


async def _invite(client: AsyncClient, patient: Actor, email: str | None, **body: Any) -> Any:
    return await client.post("/invites", json={"email": email, **body}, headers=patient.headers)


async def _token(harness: Harness, email: str | None) -> str:
    assert email is not None
    found = INVITE_LINK.search((await harness.mailbox.message(email)).text)
    assert found, "the invite email has no invite link"
    return found.group(1)


async def test_a_patient_invites_a_doctor_by_email_and_the_doctor_is_emailed_a_link(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    created = await _invite(client, people.patient, people.doctor.email, duration="7d")

    assert created.status_code == 201
    invite = created.json()
    assert invite["email"] == people.doctor.email
    assert invite["duration"] == "7d"
    assert _days_from_now(invite["expires_at"]) == pytest.approx(7, abs=0.1)
    assert await _token(harness, people.doctor.email)
    log = await client.get("/access-log", headers=people.patient.headers)
    [entry] = [e for e in log.json()["entries"] if e["action"] == "invite.create"]
    assert entry["actor"]["type"] == "patient"
    assert entry["target_type"] == "doctor_invite"
    assert entry["target_id"] == invite["id"]


async def test_the_invite_email_holds_no_record_content(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _invite(client, people.patient, people.doctor.email)

    assert people.doctor.email is not None
    email = await harness.mailbox.message(people.doctor.email)
    for body in (email.subject, email.text, email.html):
        for private in ("Asha", "Patil", people.medical_id, "1984", "female", "MS-"):
            assert private not in body
    assert "30 days" in email.text


async def test_a_doctor_accepts_and_gets_an_access_grant_for_the_chosen_duration(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _invite(client, people.patient, people.doctor.email, duration="6mo")
    token = await _token(harness, people.doctor.email)

    accepted = await client.post(f"/invites/{token}/accept", headers=people.doctor.headers)

    assert accepted.status_code == 200
    patient = accepted.json()
    assert patient["patient_id"] == people.patient.user_id
    assert patient["medical_id"] == people.medical_id
    assert patient["full_name"] == "Asha Patil"
    assert _days_from_now(patient["expires_at"]) == pytest.approx(182, abs=3)
    mine = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert mine.json() == [patient]
    async with harness.session_as(people.patient) as session:
        source = await session.scalar(
            text("select source from public.access_grants where doctor_id = :d"),
            {"d": people.doctor.user_id},
        )
    assert source == "invite"
    log = (await client.get("/access-log", headers=people.patient.headers)).json()["entries"]
    [entry] = [e for e in log if e["action"] == "invite.accept"]
    assert entry["actor"] == {
        "type": "doctor",
        "id": people.doctor.user_id,
        "name": "Dr Meera Joshi",
    }


# Refusals


async def _accept(client: AsyncClient, doctor: Actor, token: str) -> Any:
    return await client.post(f"/invites/{token}/accept", headers=doctor.headers)


async def _open_ids(client: AsyncClient, patient: Actor) -> list[str]:
    listed = await client.get("/invites", headers=patient.headers)
    assert listed.status_code == 200
    return [i["id"] for i in listed.json()]


async def _granted(client: AsyncClient, doctor: Actor) -> list[Any]:
    return (await client.get("/doctor/patients", headers=doctor.headers)).json()


async def test_an_accepted_invite_cannot_be_accepted_again(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _invite(client, people.patient, people.doctor.email)
    token = await _token(harness, people.doctor.email)
    assert (await _accept(client, people.doctor, token)).status_code == 200

    again = await _accept(client, people.doctor, token)

    assert again.status_code == 410
    assert again.json()["type"] == f"{PROBLEMS}/invite-accepted"


async def test_an_invite_expires_after_7_days(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    invite = (await _invite(client, people.patient, people.doctor.email)).json()
    token = await _token(harness, people.doctor.email)
    await harness.admin_execute(
        "update public.doctor_invites set created_at = now() - interval '7 days 1 minute',"
        " expires_at = now() - interval '1 minute' where id = :id",
        {"id": invite["id"]},
    )

    expired = await _accept(client, people.doctor, token)

    assert expired.status_code == 410
    assert expired.json()["type"] == f"{PROBLEMS}/invite-expired"
    assert await _granted(client, people.doctor) == []
    assert await _open_ids(client, people.patient) == []


async def test_a_patient_revokes_an_open_invite_and_its_link_stops_working(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    invite = (await _invite(client, people.patient, people.doctor.email)).json()
    token = await _token(harness, people.doctor.email)
    assert await _open_ids(client, people.patient) == [invite["id"]]

    revoked = await client.delete(f"/invites/{invite['id']}", headers=people.patient.headers)

    assert revoked.status_code == 204
    assert await _open_ids(client, people.patient) == []
    refused = await _accept(client, people.doctor, token)
    assert refused.status_code == 410
    assert refused.json()["type"] == f"{PROBLEMS}/invite-revoked"
    assert await _granted(client, people.doctor) == []
    again = await client.delete(f"/invites/{invite['id']}", headers=people.patient.headers)
    assert again.status_code == 404


async def test_an_accepted_invite_cannot_be_revoked(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    invite = (await _invite(client, people.patient, people.doctor.email)).json()
    await _accept(client, people.doctor, await _token(harness, people.doctor.email))

    revoked = await client.delete(f"/invites/{invite['id']}", headers=people.patient.headers)

    assert revoked.status_code == 404
    assert len(await _granted(client, people.doctor)) == 1


async def test_only_the_invited_email_can_accept(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _invite(client, people.patient, people.doctor.email)
    token = await _token(harness, people.doctor.email)

    forwarded = await _accept(client, people.other_doctor, token)

    assert forwarded.status_code == 403
    assert forwarded.json()["type"] == f"{PROBLEMS}/invite-wrong-email"
    assert await _granted(client, people.other_doctor) == []
    assert (await _accept(client, people.doctor, token)).status_code == 200


async def test_the_invited_email_matches_whatever_its_case(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    assert people.doctor.email is not None
    created = await _invite(client, people.patient, f"  {people.doctor.email.upper()} ")

    assert created.json()["email"] == people.doctor.email
    token = await _token(harness, people.doctor.email)
    assert (await _accept(client, people.doctor, token)).status_code == 200


async def test_an_unknown_token_is_not_found(client: AsyncClient, people: People) -> None:
    response = await _accept(client, people.doctor, "A" * 43)

    assert response.status_code == 404
    assert response.json()["type"] == f"{PROBLEMS}/invite-not-found"


async def test_a_malformed_email_is_rejected(client: AsyncClient, people: People) -> None:
    assert (await _invite(client, people.patient, "not an email")).status_code == 422


async def test_only_patients_invite_and_only_doctors_accept(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    assert (await _invite(client, people.doctor, people.other_doctor.email)).status_code == 403
    await _invite(client, people.patient, people.doctor.email)
    token = await _token(harness, people.doctor.email)

    assert (await _accept(client, people.other_patient, token)).status_code == 403
    assert (await client.get("/invites", headers=people.doctor.headers)).status_code == 403


async def test_a_patient_sees_and_revokes_only_their_own_invites(
    client: AsyncClient, people: People
) -> None:
    invite = (await _invite(client, people.patient, people.doctor.email)).json()

    assert await _open_ids(client, people.other_patient) == []
    other = await client.delete(f"/invites/{invite['id']}", headers=people.other_patient.headers)
    assert other.status_code == 404
    assert await _open_ids(client, people.patient) == [invite["id"]]


async def test_new_terms_block_inviting_but_not_seeing_or_withdrawing_invites(
    client: AsyncClient,
    people: People,
    publish_new_terms: Callable[[], Awaitable[str]],  # noqa: F811 - the imported fixture
) -> None:
    invite = (await _invite(client, people.patient, people.doctor.email)).json()
    await publish_new_terms()

    blocked = await _invite(client, people.patient, people.other_doctor.email)
    assert blocked.status_code == 403
    assert blocked.json()["type"] == f"{PROBLEMS}/consent-required"
    assert await _open_ids(client, people.patient) == [invite["id"]]
    revoked = await client.delete(f"/invites/{invite['id']}", headers=people.patient.headers)
    assert revoked.status_code == 204


class _DownMailer:
    async def send(self, message: EmailMessage) -> None:
        raise EmailNotSent("provider down")

    async def close(self) -> None:
        pass


async def test_no_invite_is_kept_when_its_email_cannot_be_sent(
    client: AsyncClient, local_supabase: LocalSupabase, people: People
) -> None:
    app = create_app(local_supabase.api_settings(), mailer=_DownMailer())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as down:
        failed = await _invite(down, people.patient, people.doctor.email)

    assert failed.status_code == 502
    assert failed.json()["type"] == f"{PROBLEMS}/email-not-sent"
    assert await _open_ids(client, people.patient) == []
    log = (await client.get("/access-log", headers=people.patient.headers)).json()["entries"]
    assert [e for e in log if e["action"] == "invite.create"] == []
