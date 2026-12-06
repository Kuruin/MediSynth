"""Medical IDs: ``MS-XXXX-XXXX`` in Crockford base32 (no I, L, O, U), unique per Patient."""

import re

import pytest

from medisynth.domain.medical_id import is_medical_id, new_medical_id

CROCKFORD = set("0123456789ABCDEFGHJKMNPQRSTVWXYZ")


def test_a_new_medical_id_has_the_ms_xxxx_xxxx_shape() -> None:
    assert re.fullmatch(r"MS-[0-9A-Z]{4}-[0-9A-Z]{4}", new_medical_id())


def test_medical_ids_use_only_crockford_base32() -> None:
    ids = [new_medical_id() for _ in range(2000)]
    used = {c for medical_id in ids for c in medical_id[3:].replace("-", "")}
    assert used <= CROCKFORD
    # 2000 IDs x 8 characters exercise the whole 32-character alphabet.
    assert used == CROCKFORD


def test_medical_ids_do_not_repeat() -> None:
    ids = [new_medical_id() for _ in range(10_000)]
    assert len(set(ids)) == len(ids)


@pytest.mark.parametrize("value", ["MS-7K3Q-92XD", "MS-0000-ZZZZ"])
def test_recognises_a_medical_id(value: str) -> None:
    assert is_medical_id(value)


@pytest.mark.parametrize(
    "value",
    ["MS-7K3Q-92XI", "MS-7K3Q-92XL", "MS-7K3O-92XD", "MS-7K3U-92XD", "ms-7k3q-92xd", "MS-7K3Q92XD"],
)
def test_rejects_anything_else(value: str) -> None:
    assert not is_medical_id(value)
