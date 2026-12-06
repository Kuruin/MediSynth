"""Accounts and their roles (spec #23 §3, §6.1). One account is one Patient or one Doctor."""

from dataclasses import dataclass
from datetime import date
from typing import Literal

Role = Literal["patient", "doctor"]
Sex = Literal["female", "male", "other"]
Language = Literal["en", "hi", "mr"]  # English, Hindi, Marathi

EARLIEST_DATE_OF_BIRTH = date(1900, 1, 1)


@dataclass(frozen=True)
class PatientDetails:
    """What a new Patient enters at onboarding."""

    full_name: str
    date_of_birth: date
    sex: Sex
    preferred_language: Language


@dataclass(frozen=True)
class Patient:
    medical_id: str
    details: PatientDetails


@dataclass(frozen=True)
class DoctorDetails:
    """What a new Doctor enters at onboarding: their declared medical registration."""

    full_name: str
    specialization: str
    registration_number: str
    registration_council: str


@dataclass(frozen=True)
class Doctor:
    details: DoctorDetails
    registration_verified: bool = False
    """Only MediSynth sets this; until then Patients see "registration not verified"."""


@dataclass(frozen=True)
class Account:
    """A signed-in user's standing: ``role`` is None until they finish onboarding."""

    role: Role | None
    patient: Patient | None = None
    doctor: Doctor | None = None

    @property
    def onboarded(self) -> bool:
        return self.role is not None
