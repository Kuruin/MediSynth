"""Background worker. Entry point: ``medisynth.worker:main`` (console script ``medisynth-worker``).

The procrastinate app, its jobs and ``POST /internal/wake`` arrive with the processing ticket
(spec §8, ADR 0005). Until then this entry point only proves the package wiring.
"""

import sys


def main() -> int:
    print("medisynth worker: no jobs registered yet", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
