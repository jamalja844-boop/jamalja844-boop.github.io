#!/usr/bin/env python3
"""Show, check or bump the version in every place it is declared.

    python scripts/version.py              print the current version
    python scripts/version.py check v1.2.3 fail unless all files say 1.2.3
    python scripts/version.py bump patch   1.2.3 -> 1.2.4 (also: minor, major, or an explicit 2.0.0)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    ROOT / "backend/app/version.py": r'(__version__ = ")([^"]+)(")',
    ROOT / "backend/pyproject.toml": r'(?m)^(version = ")([^"]+)(")',
    ROOT / "frontend/package.json": r'(?m)^(  "version": ")([^"]+)(")',
}
SEMVER = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$")


def versions() -> dict[Path, str]:
    out = {}
    for path, pattern in FILES.items():
        m = re.search(pattern, path.read_text())
        if not m:
            sys.exit(f"No version found in {path}")
        out[path] = m.group(2)
    return out


def current() -> str:
    found = set(versions().values())
    if len(found) != 1:
        sys.exit(f"Versions disagree: {versions()}")
    return found.pop()


def bump(kind: str) -> str:
    cur = current()
    if SEMVER.match(kind):
        new = kind
    else:
        m = SEMVER.match(cur)
        if not m:
            sys.exit(f"Current version {cur} is not semver")
        major, minor, patch = map(int, m.groups())
        new = {"major": f"{major + 1}.0.0", "minor": f"{major}.{minor + 1}.0", "patch": f"{major}.{minor}.{patch + 1}"}.get(kind)
        if not new:
            sys.exit("bump takes patch, minor, major or an explicit version")
    for path, pattern in FILES.items():
        path.write_text(re.sub(pattern, lambda m: m.group(1) + new + m.group(3), path.read_text(), count=1))
    return new


def main(argv: list[str]) -> None:
    if not argv:
        print(current())
    elif argv[0] == "check" and len(argv) == 2:
        want = argv[1].removeprefix("v")
        if current() != want:
            sys.exit(f"Tag {argv[1]} does not match version {current()}")
        print(want)
    elif argv[0] == "bump" and len(argv) == 2:
        print(bump(argv[1]))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
