"""Migration file names are unique, real timestamps (ADR 0004; parallel branches collide here).

Supabase applies ``supabase/migrations/*.sql`` in file-name order and records each timestamp
as the version, so two files with one timestamp, or a made-up time, break ordering."""

import re
from collections import Counter
from datetime import datetime
from pathlib import Path

MIGRATIONS = Path(__file__).resolve().parents[3] / "supabase" / "migrations"
NAME = re.compile(r"^(?P<stamp>\d{14})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$")


def _files() -> list[str]:
    return sorted(p.name for p in MIGRATIONS.glob("*.sql"))


def test_the_migrations_folder_is_found() -> None:
    assert len(_files()) > 0, MIGRATIONS


def test_every_name_is_timestamp_then_snake_case() -> None:
    bad = [name for name in _files() if not NAME.match(name)]

    assert bad == [], "expected YYYYMMDDHHMMSS_snake_case.sql"


def test_every_timestamp_is_a_real_date_and_time() -> None:
    bad: list[str] = []
    for name in _files():
        match = NAME.match(name)
        if match is None:
            continue
        try:
            datetime.strptime(match["stamp"], "%Y%m%d%H%M%S")
        except ValueError:
            bad.append(name)

    assert bad == []


def test_no_two_migrations_share_a_timestamp() -> None:
    stamps = Counter(name[:14] for name in _files())

    assert [stamp for stamp, count in stamps.items() if count > 1] == []
