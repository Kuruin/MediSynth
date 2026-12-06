"""Uploading a report (spec #23 stories 7-9, §7): ``POST /uploads`` creates the Upload and
issues a signed upload URL, the browser sends the file straight to Storage, then
``POST /uploads/{id}/complete`` checks the file arrived and queues the Upload."""

import hashlib
from collections.abc import AsyncGenerator
from typing import Any

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text

from tests.harness import Actor, Harness

PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Ravi Kulkarni",
    "date_of_birth": "1979-11-02",
    "sex": "male",
    "preferred_language": "hi",
}

PDF = b"%PDF-1.4\n% a tiny lab report\n%%EOF\n"


async def onboard_with_consent(client: AsyncClient, actor: Actor) -> None:
    assert (
        await client.post("/onboarding", json=PROFILE, headers=actor.headers)
    ).status_code == 201
    current = await client.get("/consents/current", headers=actor.headers)
    version = current.json()["terms"]["version"]
    accepted = await client.post(
        "/consents", json={"terms_version": version}, headers=actor.headers
    )
    assert accepted.status_code == 201


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient with current Processing consent and no Uploads."""
    actor = await harness.create_user("upload_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


def declare(content: bytes, mime_type: str = "application/pdf") -> dict[str, Any]:
    return {
        "sha256": hashlib.sha256(content).hexdigest(),
        "size_bytes": len(content),
        "mime_type": mime_type,
    }


async def put_file(signed: dict[str, Any], content: bytes, mime_type: str) -> httpx.Response:
    """Send the file to the signed upload URL, as supabase-js ``uploadToSignedUrl`` does."""
    async with httpx.AsyncClient(timeout=30.0) as storage:
        return await storage.put(
            signed["signed_url"], content=content, headers={"Content-Type": mime_type}
        )


async def test_a_patient_uploads_a_pdf_and_it_is_queued(
    client: AsyncClient, patient: Actor
) -> None:
    created = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    assert created.status_code == 201
    body = created.json()
    upload = body["upload"]
    assert upload["status"] == "awaiting_file"
    assert upload["mime_type"] == "application/pdf"
    assert upload["size_bytes"] == len(PDF)

    stored = await put_file(body["signed_upload"], PDF, "application/pdf")
    assert stored.status_code == 200, stored.text

    completed = await client.post(f"/uploads/{upload['id']}/complete", headers=patient.headers)
    assert completed.status_code == 200
    assert completed.json()["status"] == "queued"


async def upload_file(
    client: AsyncClient, actor: Actor, content: bytes, mime_type: str = "application/pdf"
) -> dict[str, Any]:
    """Create, send and complete an Upload; return it."""
    created = await client.post("/uploads", json=declare(content, mime_type), headers=actor.headers)
    assert created.status_code == 201, created.text
    stored = await put_file(created.json()["signed_upload"], content, mime_type)
    assert stored.status_code == 200, stored.text
    upload_id = created.json()["upload"]["id"]
    completed = await client.post(f"/uploads/{upload_id}/complete", headers=actor.headers)
    assert completed.status_code == 200
    return completed.json()


async def test_the_same_file_again_is_refused_as_already_uploaded(
    client: AsyncClient, patient: Actor
) -> None:
    first = await upload_file(client, patient, PDF)

    again = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    assert again.status_code == 409
    assert again.headers["content-type"] == "application/problem+json"
    assert again.json()["type"] == "https://medisynth.app/problems/duplicate-upload"
    assert again.json()["detail"] == "Already uploaded"
    assert again.json()["upload_id"] == first["id"]


async def test_a_file_that_never_arrived_can_be_sent_again(
    client: AsyncClient, patient: Actor
) -> None:
    first = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    again = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    assert again.status_code == 200
    assert again.json()["upload"]["id"] == first.json()["upload"]["id"]
    stored = await put_file(again.json()["signed_upload"], PDF, "application/pdf")
    assert stored.status_code == 200, stored.text


@pytest.mark.parametrize(
    ("mime_type", "content"),
    [
        ("image/jpeg", b"\xff\xd8\xff\xe0 a camera photo of a prescription \xff\xd9"),
        ("image/png", b"\x89PNG\r\n\x1a\n a scanned report"),
    ],
)
async def test_jpeg_and_png_photos_upload_too(
    client: AsyncClient, patient: Actor, mime_type: str, content: bytes
) -> None:
    upload = await upload_file(client, patient, content, mime_type)

    assert upload["status"] == "queued"
    assert upload["mime_type"] == mime_type


@pytest.mark.parametrize(
    "declared",
    [
        {**declare(b"<html>"), "mime_type": "text/html"},
        {**declare(b"GIF89a"), "mime_type": "image/gif"},
        {**declare(PDF), "size_bytes": 20 * 1024 * 1024 + 1},
        {**declare(PDF), "size_bytes": 0},
        {**declare(PDF), "sha256": "not-a-hash"},
    ],
)
async def test_other_types_and_files_over_20_mib_are_refused(
    client: AsyncClient, patient: Actor, declared: dict[str, Any]
) -> None:
    response = await client.post("/uploads", json=declared, headers=patient.headers)

    assert response.status_code == 422
    assert (await client.get("/uploads", headers=patient.headers)).json() == []


async def test_a_file_of_exactly_20_mib_is_accepted(client: AsyncClient, patient: Actor) -> None:
    content = b"%PDF-1.4\n" + b"0" * (20 * 1024 * 1024 - 9)

    upload = await upload_file(client, patient, content)

    assert upload["size_bytes"] == 20 * 1024 * 1024


async def test_storage_refuses_a_file_of_another_type_or_over_20_mib(
    client: AsyncClient, patient: Actor
) -> None:
    """The bucket enforces the limits too, whatever the browser declared."""
    created = await client.post("/uploads", json=declare(PDF), headers=patient.headers)
    signed = created.json()["signed_upload"]

    wrong_type = await put_file(signed, b"<html><script>", "text/html")
    too_big = await put_file(signed, b"0" * (20 * 1024 * 1024 + 1), "application/pdf")

    assert wrong_type.status_code >= 400
    assert too_big.status_code >= 400
    completed = await client.post(
        f"/uploads/{created.json()['upload']['id']}/complete", headers=patient.headers
    )
    assert completed.status_code == 409


async def test_complete_refuses_when_the_file_is_missing(
    client: AsyncClient, patient: Actor
) -> None:
    created = await client.post("/uploads", json=declare(PDF), headers=patient.headers)
    upload_id = created.json()["upload"]["id"]

    completed = await client.post(f"/uploads/{upload_id}/complete", headers=patient.headers)

    assert completed.status_code == 409
    assert completed.json()["type"] == "https://medisynth.app/problems/upload-file-missing"
    upload = await client.get(f"/uploads/{upload_id}", headers=patient.headers)
    assert upload.json()["status"] == "awaiting_file"


async def test_completing_twice_changes_nothing(client: AsyncClient, patient: Actor) -> None:
    upload = await upload_file(client, patient, PDF)

    again = await client.post(f"/uploads/{upload['id']}/complete", headers=patient.headers)

    assert again.status_code == 200
    assert again.json() == upload


async def test_a_patient_lists_their_uploads_newest_first_with_statuses(
    client: AsyncClient, patient: Actor
) -> None:
    older = await upload_file(client, patient, PDF)
    newer = await client.post("/uploads", json=declare(b"%PDF-1.4 second"), headers=patient.headers)

    listed = await client.get("/uploads", headers=patient.headers)

    assert listed.status_code == 200
    assert [(u["id"], u["status"]) for u in listed.json()] == [
        (newer.json()["upload"]["id"], "awaiting_file"),
        (older["id"], "queued"),
    ]
    one = await client.get(f"/uploads/{older['id']}", headers=patient.headers)
    assert one.json() == older


async def test_uploading_is_logged_in_the_access_log(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    created = await client.post(
        "/uploads",
        json=declare(PDF),
        headers={**patient.headers, "User-Agent": "upload-test"},
    )
    upload_id = created.json()["upload"]["id"]

    async with harness.session_as(patient) as session:
        log = (
            await session.execute(
                text(
                    "select patient_id::text, actor_type, actor_id::text, target_type,"
                    " target_id::text, user_agent from public.access_log"
                    " where action = 'upload.create'"
                )
            )
        ).all()
    assert [tuple(row) for row in log] == [
        (patient.user_id, "patient", patient.user_id, "upload", upload_id, "upload-test")
    ]


async def test_a_refused_duplicate_is_not_logged(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    await upload_file(client, patient, PDF)
    await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    async with harness.session_as(patient) as session:
        count = await session.scalar(
            text("select count(*) from public.access_log where action = 'upload.create'")
        )
    assert count == 1


@pytest.fixture
async def without_consent(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient who finished onboarding but has not accepted the terms."""
    actor = await harness.create_user("upload_no_consent")
    response = await client.post("/onboarding", json=PROFILE, headers=actor.headers)
    assert response.status_code == 201
    yield actor
    await harness.delete_user(actor)


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/uploads"),
        ("GET", "/uploads"),
        ("GET", "/uploads/00000000-0000-0000-0000-000000000000"),
        ("POST", "/uploads/00000000-0000-0000-0000-000000000000/complete"),
    ],
)
async def test_uploads_need_current_processing_consent(
    client: AsyncClient, without_consent: Actor, method: str, path: str
) -> None:
    body = declare(PDF) if path == "/uploads" and method == "POST" else None
    response = await client.request(method, path, json=body, headers=without_consent.headers)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/consent-required"


async def test_a_doctor_cannot_upload(client: AsyncClient, harness: Harness) -> None:
    doctor = await harness.create_user("upload_doctor")
    try:
        onboarded = await client.post(
            "/onboarding",
            json={
                "role": "doctor",
                "full_name": "Dr. Sunita Rao",
                "specialization": "General medicine",
                "registration_number": "MMC-12345",
                "registration_council": "Maharashtra Medical Council",
            },
            headers=doctor.headers,
        )
        assert onboarded.status_code == 201
        response = await client.post("/uploads", json=declare(PDF), headers=doctor.headers)
    finally:
        await harness.delete_user(doctor)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/wrong-role"


async def test_another_patients_upload_is_not_found(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)
    other = await harness.create_user("upload_other")
    try:
        await onboard_with_consent(client, other)
        one = await client.get(f"/uploads/{upload['id']}", headers=other.headers)
        completed = await client.post(f"/uploads/{upload['id']}/complete", headers=other.headers)
        listed = await client.get("/uploads", headers=other.headers)
    finally:
        await harness.delete_user(other)

    assert one.status_code == 404
    assert completed.status_code == 404
    assert listed.json() == []
