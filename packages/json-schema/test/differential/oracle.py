"""Reference verdicts from Python jsonschema (Draft202012Validator).

Reads [{"schema": ..., "tests": [instance, ...]}, ...] on stdin and writes
{"versions": {...}, "results": [...], "decimal": [...]} on stdout, with one
list of verdicts per schema. A verdict is true, false, or the string "error"
when the validator raised.

"results" is the reference verdict. "decimal" repeats the run with every
non-integer number parsed as decimal.Decimal, so that arithmetic is exact. The
generator uses it to tell a real difference from binary floating point noise.

Format assertion stays off (no format_checker), which is the default.
"""

import json
import platform
import sys
from decimal import Decimal
from importlib.metadata import version

from jsonschema import Draft202012Validator


def verdicts_for(groups: list) -> list:
    results = []
    for group in groups:
        schema = group["schema"]
        # A schema the generator emits must be a valid 2020-12 schema.
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema)
        verdicts = []
        for instance in group["tests"]:
            try:
                verdicts.append(validator.is_valid(instance))
            except Exception:  # noqa: BLE001 - any failure is a finding
                verdicts.append("error")
        results.append(verdicts)
    return results


def main() -> None:
    text = sys.stdin.read()
    json.dump(
        {
            "versions": {
                "python": platform.python_version(),
                "jsonschema": version("jsonschema"),
                "referencing": version("referencing"),
            },
            "results": verdicts_for(json.loads(text)),
            "decimal": verdicts_for(json.loads(text, parse_float=Decimal)),
        },
        sys.stdout,
    )


if __name__ == "__main__":
    main()
