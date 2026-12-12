from app import media
from app.agents.base import extract_json
from app.agents.creative import fit_tags, sanitize_title, split_sentences


def test_srt_timing(tmp_path):
    out = media.build_srt(["Een twee drie.", "Vier vijf."], [2.0, 1.0], tmp_path / "s.srt", max_chars=50)
    text = out.read_text()
    assert "00:00:00,000 --> 00:00:02,000" in text
    assert "00:00:02,000 --> 00:00:03,000" in text


def test_motion_clip_and_mix(tmp_path):
    from app.providers.local import design_card
    img = design_card("Test", tmp_path / "c.png", 540, 960, "nl", "s")
    clip = media.motion_clip(img, tmp_path / "c.mp4", 1.0, 540, 960)
    info = media.probe(clip)
    assert (info["width"], info["height"]) == (540, 960) and abs(info["duration"] - 1.0) < 0.1


def test_text_helpers():
    assert sanitize_title("<b>Titel</b>" + "x" * 200) == "bTitel/b" + "x" * 92
    tags = fit_tags(["a" * 300, "b" * 300, "a" * 300, "c"])
    assert sum(len(t) for t in tags) + len(tags) - 1 <= 500 and tags[0] == "a" * 300
    assert split_sentences("Hoi. Hoe gaat het? Goed!\nKlaar") == ["Hoi.", "Hoe gaat het?", "Goed!", "Klaar"]
    assert extract_json('tekst ```json\n{"a": 1}\n``` meer') == {"a": 1}
