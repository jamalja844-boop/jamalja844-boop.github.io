"""De server-detector (GPS-boxen) moet exact dezelfde uitkomst geven als de app-detector op dezelfde scenario's."""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from app import detector as D
from tests.scenario import SCENARIOS, expand


def hhmm(t):
    return datetime.fromtimestamp(t / 1000, tz=timezone.utc).astimezone(ZoneInfo("Europe/Amsterdam")).strftime("%H:%M")


def simulate(sc):
    cfg = {**D.DEFAULT_CONFIG, **sc["config"]}
    ctx = {"places": sc["places"], "defaultVehicleId": sc["defaultVehicleId"], "hardware": sc["hardware"]}
    state, trips, open_, discards, prompts = D.initial_state(), [], None, 0, []
    for ev in expand(sc):
        state, actions = D.step(state, ev, ctx, cfg)
        for a in actions:
            if a["type"] == "start":
                open_ = {"start": hhmm(a["at"]), "via": a["via"], "vehicle": a["vehicleId"]}
            elif a["type"] == "end":
                trips.append({**open_, "end": hhmm(a["at"]), "saved": hhmm(ev["t"]), "place": a["placeId"],
                              "tempStops": a["tempStops"], "reason": a["reason"], "warnings": a["warnings"], "km": a["distKm"]})
                open_ = None
            elif a["type"] == "discard":
                discards += 1
                open_ = None
            elif a["type"] == "prompt":
                prompts.append(a["code"])
    return trips, open_, discards, prompts


@pytest.mark.parametrize("sc", SCENARIOS, ids=[s["name"] for s in SCENARIOS])
def test_scenario(sc):
    trips, open_, discards, prompts = simulate(sc)
    e = sc["expect"]
    assert len(trips) == len(e["trips"]), trips
    for want, got in zip(e["trips"], trips):
        for k in ("start", "end", "saved", "place", "tempStops", "via", "vehicle", "reason"):
            if k in want:
                assert got[k] == want[k], (k, got)
        for w in want.get("warnings_include", []):
            assert w in got["warnings"], got
    assert discards == e["discards"]
    if e.get("open") is False:
        assert open_ is None, open_
    for p in e.get("prompts", []):
        assert p in prompts


def test_state_is_json_serialisable():
    import json
    sc = SCENARIOS[0]
    state = D.initial_state()
    ctx = {"places": sc["places"], "defaultVehicleId": 1}
    for i, ev in enumerate(expand(sc)):
        state, _ = D.step(state, ev, ctx, D.DEFAULT_CONFIG)
        if i % 50 == 0:
            state = json.loads(json.dumps(state))
    assert state["phase"] == "idle"
