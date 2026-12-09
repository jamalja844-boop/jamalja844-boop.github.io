import pytest

from app.pipeline.assembler import chunk_text, srt_time, subtitle_cues
from app.pipeline.planner import extract_json, normalize, target_scene_count
from app.providers.comfyui import frames_for, load_builtin_workflow
from app.providers.templating import fill, json_path


def test_template_fill_types_and_defaults():
    t = {"a": "{{w}}", "b": "x {{w}}px", "c": "{{steps|20}}", "d": ["{{p}}"], "e": "{{f|1.5}}"}
    assert fill(t, {"w": 832, "p": "cat"}) == {"a": 832, "b": "x 832px", "c": 20, "d": ["cat"], "e": 1.5}
    with pytest.raises(KeyError):
        fill({"a": "{{missing}}"}, {})
    assert json_path({"output": [{"url": "u"}]}, "output[0].url") == "u"


@pytest.mark.parametrize("name", ["flux_t2i", "wan21_t2v", "wan21_i2v", "ltxv_t2v", "esrgan_upscale_image"])
def test_builtin_workflows_are_valid_api_format(name):
    wf = load_builtin_workflow(name)
    for node_id, node in wf.items():
        assert "class_type" in node and "inputs" in node
        for v in node["inputs"].values():
            if isinstance(v, list) and len(v) == 2 and isinstance(v[0], str):
                assert v[0] in wf, f"{name}: node {node_id} links to missing {v[0]}"
    filled = fill(wf, {"prompt": "p", "negative_prompt": "n", "width": 832, "height": 480, "seed": 1, "fps": 16,
                       "frames": 81, "input_image": "x.png"})
    assert "{{" not in str(filled)


def test_frames():
    assert frames_for(5, 16) == 77 and (frames_for(5, 16) - 1) % 4 == 0
    assert (frames_for(4, 24, 8) - 1) % 8 == 0


def test_planner_helpers():
    assert target_scene_count(900) == 129 and target_scene_count(5) == 1
    assert extract_json('blah ```json\n{"scenes": [1]}\n``` end') == {"scenes": [1]}
    n = normalize({"scenes": [{"narration": "a", "visual_prompt": "b", "duration_seconds": 5}] * 4}, 30)
    assert abs(sum(s["duration_seconds"] for s in n["scenes"]) - 30) < 0.1


def test_subtitles():
    assert srt_time(3661.5) == "01:01:01,500"
    assert chunk_text("een twee drie vier vijf zes zeven acht negen tien", 8) == [
        "een twee drie vier vijf zes zeven acht", "negen tien"]
    cues = subtitle_cues([{"start": 10, "narration": "Hallo wereld. Dit is een test.", "speech_seconds": 2}])
    assert cues[0][0] >= 10 and cues[-1][1] <= 12.2


def test_subtitles_use_narration_text_with_whisper_timing():
    narration = "Bijen maken honing in hun nest. Dat is een wonder."
    garbled = [{"start": 0.5, "end": 2.0, "text": "Bij een markenholing in Den Nist."},
               {"start": 3.0, "end": 4.0, "text": "Dat is een wonder."}]
    cues = subtitle_cues([{"start": 10, "narration": narration, "speech_seconds": 5, "segments": garbled}])
    assert " ".join(c[2] for c in cues) == narration  # the script's text, not Whisper's mishearing
    assert cues[0][0] == 10.5  # starts when speech starts
    assert abs(cues[-1][1] - 14.0) < 1e-6  # ends when speech ends
    assert all(not (12.0 < c[0] < 13.0) for c in cues)  # no cue starts inside the pause


def test_subtitles_from_whisper_text_without_narration():
    cues = subtitle_cues([{"start": 0, "narration": "", "segments": [{"start": 1, "end": 2, "text": "Hallo daar"}]}])
    assert cues == [(1, 2, "Hallo daar")]


def test_licensing(db):
    from datetime import UTC, datetime, timedelta

    from app.core import licensing

    key = licensing.issue(db, license_id="L1", customer="Klant BV", plan="pro", seats=3,
                          expires_at=datetime.now(UTC) + timedelta(days=30))
    payload = licensing.verify(key, licensing.public_key_pem(db))
    assert payload["cus"] == "Klant BV" and payload["seats"] == 3
    body = key.split(".")
    with pytest.raises(ValueError):
        licensing.verify(f"{body[0]}.{body[1]}x.{body[2]}", licensing.public_key_pem(db))


def test_settings_accept_empty_and_comma_separated_env(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("AVS_CORS_ORIGINS", "")
    monkeypatch.setenv("AVS_GITHUB_TOKEN", "")
    assert Settings().cors_origins == ["http://localhost:5173", "http://localhost:8080"]
    monkeypatch.setenv("AVS_CORS_ORIGINS", "https://a.example/, https://b.example")
    assert Settings().cors_origins == ["https://a.example", "https://b.example"]


def test_scene_headlines():
    from app.pipeline.planner import headline

    assert headline("Tip één: maak je magnetron schoon met water.") == "Tip één"
    assert headline("Wil je een keuken die straalt? Hier zijn drie tips.") == "Wil je een keuken die straalt?"
    assert headline("Geen tijd om zelf te poetsen of te boenen in je hele huis vandaag? Wij doen het.") == \
        "Geen tijd om zelf te poetsen…"


def test_installed_piper_voice_replaces_espeak(db):
    from sqlalchemy import select

    from app.bootstrap import ensure_builtin_providers
    from app.models import AIModel, Provider
    from app.pipeline.producer import local_voice

    ensure_builtin_providers(db)
    ensure_builtin_providers(db)  # idempotent
    voices = db.scalars(select(AIModel).join(Provider).where(Provider.kind == "piper")).all()
    assert len(voices) == 4 and {v.install_state for v in voices} == {"not_installed"}
    assert local_voice(db, "nl") is None  # nothing downloaded: eSpeak stays the fallback
    by_ref = {v.model_ref: v for v in voices}
    by_ref["en_US-lessac-medium"].install_state = "installed"
    by_ref["nl_BE-nathalie-medium"].install_state = "installed"
    db.commit()
    assert local_voice(db, "nl").model_ref == "nl_BE-nathalie-medium"
    assert local_voice(db, "en").model_ref == "en_US-lessac-medium"
    assert local_voice(db, "de") is None
