"""Correcting and deleting a Finding (spec #23 stories 12 and 13, §6.2 ``finding_corrections``,
§7 Record): a Correction never overwrites what was printed, and the Timeline shows both."""

from collections.abc import AsyncGenerator
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from medisynth.extraction import FixtureExtractor
from medisynth.worker.processing import Processor
from tests.harness import Actor, Harness
from tests.test_processing import FIXTURES
from tests.test_timeline import processed
from tests.test_uploads import onboard_with_consent


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("findings_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


@pytest.fixture
async def processor(harness: Harness) -> AsyncGenerator[Processor]:
    async with harness.processor(FixtureExtractor(FIXTURES)) as p:
        yield p


async def _timeline(client: AsyncClient, actor: Actor) -> dict[str, Any]:
    got = await client.get("/timeline", headers=actor.headers)
    assert got.status_code == 200, got.text
    return got.json()


async def _finding(client: AsyncClient, actor: Actor, **match: str) -> dict[str, Any]:
    for report in (await _timeline(client, actor))["reports"]:
        for f in report["findings"]:
            if all(f.get(k) == v for k, v in match.items()):
                return f
    raise AssertionError(f"no Finding matching {match}")


async def test_a_correction_shows_on_the_timeline_with_the_original_kept(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    tg = await _finding(client, patient, test_as_printed="TG")

    got = await client.patch(
        f"/findings/{tg['id']}", headers=patient.headers, json={"value_as_printed": "17.9"}
    )

    assert got.status_code == 200, got.text
    after = await _finding(client, patient, id=tg["id"])
    assert after["value_as_printed"] == "179"  # as printed, never overwritten
    assert [
        (c["field"], c["original_value"], c["corrected_value"]) for c in after["corrections"]
    ] == [("value_as_printed", "179", "17.9")]
    assert got.json() == after


async def _logged(harness: Harness, actor: Actor, action: str) -> list[tuple[Any, ...]]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(
            text(
                "select actor_type, actor_id::text, target_type, target_id::text"
                " from public.access_log where action = :action"
            ),
            {"action": action},
        )
        return [tuple(r) for r in rows]


async def test_a_correction_is_logged(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    tg = await _finding(client, patient, test_as_printed="TG")

    await client.patch(
        f"/findings/{tg['id']}",
        headers=patient.headers,
        json={"value_as_printed": "17.9", "unit": "mmol/L"},
    )

    # One entry per correction request, not per field.
    assert await _logged(harness, patient, "finding.correct") == [
        ("patient", patient.user_id, "finding", tg["id"])
    ]


async def test_the_latest_correction_of_each_field_is_shown_and_the_original_kept(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S015.pdf")  # a prescription
    med = await _finding(client, patient, kind="medication")
    url = f"/findings/{med['id']}"

    await client.patch(url, headers=patient.headers, json={"dose": "5 mg", "frequency": "Daily"})
    await client.patch(url, headers=patient.headers, json={"dose": "  10 mg  "})

    after = await _finding(client, patient, id=med["id"])
    assert after["dose"] == med["dose"]
    assert [
        (c["field"], c["original_value"], c["corrected_value"]) for c in after["corrections"]
    ] == [
        ("dose", med["dose"], "10 mg"),
        ("frequency", med["frequency"], "Daily"),
    ]


@pytest.mark.parametrize(
    ("body", "problem"),
    [
        ({"dose": "5 mg"}, "field-not-correctable"),  # a medication field on a test result
        ({}, None),
        ({"value_as_printed": "   "}, None),
        ({"value_as_printed": None}, None),
        ({"deleted_at": "2026-01-01T00:00:00Z"}, None),
        ({"value_as_printed": "x" * 501}, None),
    ],
)
async def test_a_correction_must_be_a_value_for_a_field_of_that_finding(
    client: AsyncClient,
    patient: Actor,
    processor: Processor,
    body: dict[str, Any],
    problem: str | None,
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    tg = await _finding(client, patient, test_as_printed="TG")

    got = await client.patch(f"/findings/{tg['id']}", headers=patient.headers, json=body)

    assert got.status_code == 422, got.text
    if problem:
        assert got.json()["type"] == f"https://medisynth.app/problems/{problem}"
        assert got.json()["fields"] == ["dose"]
    assert (await _finding(client, patient, id=tg["id"]))["corrections"] == []


async def test_deleting_a_finding_hides_it_from_the_timeline_and_is_logged(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    tg = await _finding(client, patient, test_as_printed="TG")

    got = await client.delete(f"/findings/{tg['id']}", headers=patient.headers)

    assert got.status_code == 204, got.text
    names = [
        f["test_as_printed"]
        for r in (await _timeline(client, patient))["reports"]
        for f in r["findings"]
    ]
    assert "TG" not in names
    assert len(names) == 4
    assert await _logged(harness, patient, "finding.delete") == [
        ("patient", patient.user_id, "finding", tg["id"])
    ]
    # Already deleted: nothing left to delete or correct.
    again = await client.delete(f"/findings/{tg['id']}", headers=patient.headers)
    assert again.status_code == 404
    assert again.json()["type"] == "https://medisynth.app/problems/finding-not-found"
    patched = await client.patch(
        f"/findings/{tg['id']}", headers=patient.headers, json={"unit": "mg"}
    )
    assert patched.status_code == 404


async def test_a_patient_cannot_correct_or_delete_another_patients_finding(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    tg = await _finding(client, patient, test_as_printed="TG")
    other = await harness.create_user("findings_other")
    try:
        await onboard_with_consent(client, other)

        patched = await client.patch(
            f"/findings/{tg['id']}", headers=other.headers, json={"value_as_printed": "1"}
        )
        deleted = await client.delete(f"/findings/{tg['id']}", headers=other.headers)

        assert (patched.status_code, deleted.status_code) == (404, 404)
        assert await _finding(client, patient, id=tg["id"]) == tg
        assert await _logged(harness, other, "finding.correct") == []
    finally:
        await harness.delete_user(other)
