"""The card's age is whole years from the profile's date of birth (spec #23 §6.4 field 1)."""

from datetime import date

import pytest

from medisynth.domain.emergency_card import age_on


@pytest.mark.parametrize(
    ("born", "today", "age"),
    [
        (date(1970, 1, 15), date(2026, 12, 6), 56),
        (date(1970, 12, 7), date(2026, 12, 6), 55),  # birthday tomorrow
        (date(1970, 12, 6), date(2026, 12, 6), 56),  # birthday today
        (date(2000, 2, 29), date(2027, 2, 28), 26),  # leap-day birthday, non-leap year
        (date(2026, 1, 1), date(2026, 12, 6), 0),
    ],
)
def test_age_on(born: date, today: date, age: int) -> None:
    assert age_on(born, today) == age
