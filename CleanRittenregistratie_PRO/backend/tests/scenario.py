"""Zet een testscenario (../../tests/rit-scenarios.json) om in gebeurtenissen; gelijk aan web/src/auto/scenario.ts.
Alleen synthetische, fictieve testroutes."""
import json
import math
from datetime import datetime
from pathlib import Path

M = 111320
SCENARIOS = json.loads((Path(__file__).resolve().parents[2] / "tests" / "rit-scenarios.json").read_text(encoding="utf-8"))


def _flat(a, b):
    dy = (b[0] - a[0]) * M
    dx = (b[1] - a[1]) * M * math.cos(a[0] * math.pi / 180)
    return math.sqrt(dx * dx + dy * dy)


def _lerp(path, frac):
    seg = [_flat(path[i - 1], path[i]) for i in range(1, len(path))]
    want = frac * sum(seg)
    for i, sl in enumerate(seg):
        if want <= sl or i == len(seg) - 1:
            f = min(1, want / sl) if sl else 1
            return [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]
        want -= sl
    return path[-1]


def _jitter(p, k, j):
    dx = ((k * 37) % 11 - 5) * j / 5
    dy = ((k * 53) % 13 - 6) * j / 6
    return [p[0] + dy / M, p[1] + dx / (M * math.cos(p[0] * math.pi / 180))]


def expand(sc):
    step = sc["interval_s"] * 1000
    t = datetime.fromisoformat(sc["start"]).timestamp() * 1000
    pos = sc["script"][0]["park"]["at"]
    k = 0
    ev = []
    for item in sc["script"]:
        kind, a = next(iter(item.items()))
        if kind == "bt":
            ev.append({"type": "bt", "t": t, "connected": a["connected"], "vehicleId": a["vehicle"]})
        elif kind == "activity":
            ev.append({"type": "activity", "t": t, "kind": a})
        elif kind in ("park", "noise"):
            if a.get("at"):
                pos = a["at"]
            for _ in range(round(a["min"] * 60000 / step)):
                t += step
                k += 1
                if kind == "noise" and a.get("outliers") and k % 5 == 0:
                    o = _jitter([pos[0] + 500 / M, pos[1]], k, 50)
                    ev.append({"type": "loc", "t": t, "lat": o[0], "lon": o[1], "acc": 250, "speed": None})
                else:
                    p = _jitter(pos, k, a["jitter"] if kind == "noise" else 6)
                    ev.append({"type": "loc", "t": t, "lat": p[0], "lon": p[1], "acc": a.get("acc", 8),
                               "speed": None if kind == "noise" else 0})
                ev.append({"type": "tick", "t": t})
        elif kind in ("drive", "walk"):
            path = [pos, *a.get("via", []), a["to"]]
            total = sum(_flat(path[i - 1], path[i]) for i in range(1, len(path)))
            n = round(a["min"] * 60000 / step)
            speed = total / (a["min"] * 60)
            for i in range(1, n + 1):
                t += step
                k += 1
                p = _lerp(path, i / n)
                ev.append({"type": "loc", "t": t, "lat": p[0], "lon": p[1], "acc": 8, "speed": None if a.get("nospeed") else speed})
            pos = a["to"]
        elif kind == "gap":
            for _ in range(round(a["min"] * 60000 / step)):
                t += step
                ev.append({"type": "tick", "t": t})
            if a.get("to"):
                pos = a["to"]
    return ev
