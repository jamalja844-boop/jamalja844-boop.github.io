"""Fill ``{{name}}`` / ``{{name|default}}`` placeholders in JSON-like templates.

A string that is *only* a placeholder is replaced by the typed value (int/float/bool kept),
placeholders inside longer strings are replaced textually.
"""

from __future__ import annotations

import copy
import re
from typing import Any

_FULL = re.compile(r"^\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}$")
_PART = re.compile(r"\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}")


def _coerce(default: str) -> Any:
    for cast in (int, float):
        try:
            return cast(default)
        except ValueError:
            pass
    if default.lower() in ("true", "false"):
        return default.lower() == "true"
    return default


def _lookup(values: dict[str, Any], key: str, default: str | None) -> Any:
    if key in values and values[key] is not None:
        return values[key]
    if default is not None:
        return _coerce(default)
    raise KeyError(f"Template placeholder '{key}' has no value")


def fill(template: Any, values: dict[str, Any]) -> Any:
    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            return {k: walk(v) for k, v in node.items()}
        if isinstance(node, list):
            return [walk(v) for v in node]
        if isinstance(node, str):
            m = _FULL.match(node)
            if m:
                return _lookup(values, m.group(1), m.group(2))
            return _PART.sub(lambda mm: str(_lookup(values, mm.group(1), mm.group(2))), node)
        return node

    return walk(copy.deepcopy(template))


def json_path(data: Any, path: str) -> Any:
    """Minimal dotted path lookup: ``output.0.url`` / ``images[0].url``."""
    cur = data
    for part in re.split(r"\.|\[|\]", path):
        if part == "":
            continue
        if isinstance(cur, list):
            cur = cur[int(part)]
        elif isinstance(cur, dict):
            cur = cur[part]
        else:
            raise KeyError(path)
    return cur
