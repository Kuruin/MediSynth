"""The Emergency card (GLOSSARY; spec #23 §6.4): what first responders need, typed by the
Patient.

Every field is an ``Answer``: a value, "None known" or "Prefer not to say", or not answered
yet (``state`` None). An empty field never means "none". Required fields must be answered
before the card can be active, and are always visible; optional fields are visible by the
Patient's choice. Name, age and sex come from the Patient's profile, not from here.
"""

from datetime import date
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

AnswerState = Literal["value", "none_known", "prefer_not_to_say"]

FieldName = Literal[
    "allergies",
    "blood_thinners",
    "critical_conditions",
    "medications",
    "implanted_devices",
    "blood_group",
    "emergency_contacts",
    "languages",
]

REQUIRED_FIELDS: tuple[FieldName, ...] = (
    "allergies",
    "blood_thinners",
    "critical_conditions",
    "emergency_contacts",
)
"""Must be answered to activate, in display order."""

MAX_EMERGENCY_CONTACTS = 2

Condition = Literal[
    "diabetes",
    "epilepsy",
    "heart_disease",
    "asthma_copd",
    "kidney_disease",
    "bleeding_disorder",
    "pregnancy",
]

BloodGroup = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Phone = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^\+?[0-9][0-9 ()-]{5,19}$")
]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Allergy(_Strict):
    substance: ShortText
    reaction: ShortText
    """What happens: required, so a first responder knows how serious it is."""


class CriticalConditions(_Strict):
    conditions: list[Condition] = Field(default_factory=list[Condition], max_length=7)
    other: Text | None = None
    """Anything critical the checklist does not name."""

    @model_validator(mode="after")
    def _not_empty(self) -> Self:
        if not self.conditions and self.other is None:
            raise ValueError("name at least one condition, or answer None known")
        return self


class EmergencyContact(_Strict):
    name: ShortText
    relationship: ShortText | None = None
    phone: Phone


class Answer[T](_Strict):
    state: AnswerState | None = None
    """None: not answered yet. Never read it as "none"."""
    value: T | None = None
    """Set only when ``state`` is "value"."""
    visible: bool = True
    """Shown on the public card. Always True for required fields."""

    @model_validator(mode="after")
    def _value_matches_state(self) -> Self:
        if self.state == "value":
            if self.value is None or self.value == []:
                raise ValueError("a field answered with a value needs one")
        elif self.value is not None:
            raise ValueError("only a field answered with a value may hold one")
        return self

    @property
    def answered(self) -> bool:
        return self.state is not None


# Concrete answers, so the OpenAPI schema (and the web app's types) get readable names.
class AllergiesAnswer(Answer[Annotated[list[Allergy], Field(max_length=20)]]):
    pass


class TextAnswer(Answer[Text]):
    pass


class ConditionsAnswer(Answer[CriticalConditions]):
    pass


class BloodGroupAnswer(Answer[BloodGroup]):
    pass


class ContactsAnswer(
    Answer[Annotated[list[EmergencyContact], Field(max_length=MAX_EMERGENCY_CONTACTS)]]
):
    """Answered only with contacts: at least one is required to activate."""


class EmergencyCardFields(_Strict):
    """Everything the Patient types on their card, in display order."""

    photo_visible: bool = False
    """Show the photo (if uploaded) on the public card."""
    allergies: AllergiesAnswer = AllergiesAnswer()
    blood_thinners: TextAnswer = TextAnswer()
    critical_conditions: ConditionsAnswer = ConditionsAnswer()
    medications: TextAnswer = TextAnswer()
    """Other current medications."""
    implanted_devices: TextAnswer = TextAnswer()
    blood_group: BloodGroupAnswer = BloodGroupAnswer()
    """Self-reported: the card labels it so."""
    emergency_contacts: ContactsAnswer = ContactsAnswer()
    languages: TextAnswer = TextAnswer()
    """Languages the Patient speaks."""

    @model_validator(mode="after")
    def _rules(self) -> Self:
        if self.emergency_contacts.state not in (None, "value"):
            raise ValueError("emergency contacts take at least one contact")
        # Required fields are always visible, whatever the client sent.
        for name in REQUIRED_FIELDS:
            answer: Answer[object] = getattr(self, name)
            if not answer.visible:
                object.__setattr__(self, name, answer.model_copy(update={"visible": True}))
        return self

    def missing(self) -> list[FieldName]:
        """Required fields not answered yet, in display order: the card can't be active."""
        return [name for name in REQUIRED_FIELDS if not getattr(self, name).answered]

    @property
    def complete(self) -> bool:
        return not self.missing()


def age_on(born: date, today: date) -> int:
    """Age in whole years on ``today``."""
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))
