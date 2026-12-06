"""Role guards (spec #23 §3): Patient endpoints refuse Doctors and Doctor endpoints refuse
Patients, so being a Doctor reaches no Patient endpoint. Routers opt in with
``APIRouter(dependencies=PATIENTS_ONLY)`` or ``DOCTORS_ONLY``; checked here on stand-in routes."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass

import pytest
from fastapi import APIRouter
from httpx import ASGITransport, AsyncClient

from medisynth.api import create_app
from medisynth.api.deps import DOCTORS_ONLY, PATIENTS_ONLY
from tests.harness import Actor, Harness, LocalSupabase

WRONG_ROLE = "https://medisynth.app/problems/wrong-role"


@dataclass(frozen=True)
class People:
    patient: Actor
    doctor: Actor
    newcomer: Actor


@pytest.fixture
async def guarded(local_supabase: LocalSupabase) -> AsyncGenerator[AsyncClient]:
    app = create_app(local_supabase.api_settings())
    patients = APIRouter(dependencies=PATIENTS_ONLY)
    doctors = APIRouter(dependencies=DOCTORS_ONLY)

    @patients.get("/patient-thing")
    async def patient_thing() -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"ok": "patient"}

    @doctors.get("/doctor-thing")
    async def doctor_thing() -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"ok": "doctor"}

    app.include_router(patients)
    app.include_router(doctors)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture(scope="module")
async def people(harness: Harness) -> AsyncGenerator[People]:
    created = People(
        patient=await harness.create_user("guard_patient"),
        doctor=await harness.create_user("guard_doctor"),
        newcomer=await harness.create_user("guard_newcomer"),
    )
    try:
        await harness.admin_execute(
            "insert into public.profiles (user_id, role) values (:p, 'patient'), (:d, 'doctor')",
            {"p": created.patient.user_id, "d": created.doctor.user_id},
        )
        yield created
    finally:
        for actor in (created.patient, created.doctor, created.newcomer):
            await harness.delete_user(actor)


async def test_a_patient_reaches_patient_endpoints(guarded: AsyncClient, people: People) -> None:
    response = await guarded.get("/patient-thing", headers=people.patient.headers)

    assert response.status_code == 200


async def test_a_doctor_cannot_reach_patient_endpoints(
    guarded: AsyncClient, people: People
) -> None:
    response = await guarded.get("/patient-thing", headers=people.doctor.headers)

    assert response.status_code == 403
    assert response.json()["type"] == WRONG_ROLE


async def test_a_doctor_reaches_doctor_endpoints(guarded: AsyncClient, people: People) -> None:
    response = await guarded.get("/doctor-thing", headers=people.doctor.headers)

    assert response.status_code == 200


async def test_a_patient_cannot_reach_doctor_endpoints(
    guarded: AsyncClient, people: People
) -> None:
    response = await guarded.get("/doctor-thing", headers=people.patient.headers)

    assert response.status_code == 403
    assert response.json()["type"] == WRONG_ROLE


@pytest.mark.parametrize("path", ["/patient-thing", "/doctor-thing"])
async def test_a_user_without_a_role_reaches_neither(
    guarded: AsyncClient, people: People, path: str
) -> None:
    response = await guarded.get(path, headers=people.newcomer.headers)

    assert response.status_code == 403
    assert response.json()["type"] == WRONG_ROLE


@pytest.mark.parametrize("path", ["/patient-thing", "/doctor-thing"])
async def test_guarded_endpoints_need_a_signed_in_user(guarded: AsyncClient, path: str) -> None:
    response = await guarded.get(path)

    assert response.status_code == 401
