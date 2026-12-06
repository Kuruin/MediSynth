"""The Medical ID: a Patient's short identifier, e.g. ``MS-7K3Q-92XD`` (see GLOSSARY.md).

Eight random Crockford base32 characters (no I, L, O, U, so it reads aloud and types without
ambiguity): 32**8, about 10**12 IDs. Uniqueness is enforced by the database; the API retries
on the (vanishingly rare) collision.
"""

import re
import secrets

CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

_PATTERN = re.compile(r"MS-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}")


def new_medical_id() -> str:
    chars = "".join(secrets.choice(CROCKFORD_BASE32) for _ in range(8))
    return f"MS-{chars[:4]}-{chars[4:]}"


def is_medical_id(value: str) -> bool:
    return _PATTERN.fullmatch(value) is not None
