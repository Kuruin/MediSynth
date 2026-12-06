"""Print the API's OpenAPI schema as JSON: ``python -m medisynth.api.openapi``.

``scripts/api-types.sh`` turns it into the web app's TypeScript types (spec §7).
"""

import json
import sys

from medisynth.api.app import create_app


def main() -> None:
    schema = create_app().openapi()
    sys.stdout.write(json.dumps(schema, indent=2, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
