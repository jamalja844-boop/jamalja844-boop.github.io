"""Controleert dat provider-adapters de officiële API-contracten correct aanroepen (zonder echte netwerkcalls)."""
import json

import httpx
import pytest

from app.providers import elevenlabs_provider, gemini_provider, openai_provider, youtube
from app.providers.base import ProviderError, ProviderNotConfigured
from app.providers.registry import PROVIDERS, resolve


def mock(monkeypatch, module, handler):
    monkeypatch.setattr(module, "http_client", lambda timeout=0: httpx.Client(transport=httpx.MockTransport(handler)))


def test_no_keys_means_not_configured():
    for name in ("anthropic", "openai", "gemini", "elevenlabs", "ollama"):
        assert PROVIDERS[name].is_configured() is False
    with pytest.raises(ProviderNotConfigured):
        resolve("llm", None)
    with pytest.raises(ProviderNotConfigured):
        resolve("llm", "openai:gpt-5")
    p, _ = resolve("image", None)
    assert p.name == "local_design" and p.paid is False
    with pytest.raises(ProviderNotConfigured):
        PROVIDERS["anthropic"].complete("s", "p")


def test_openai_chat_request_and_cost(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-x")
    from app.config import get_settings
    get_settings.cache_clear()
    seen = {}

    def handler(req: httpx.Request):
        seen["url"], seen["auth"], seen["body"] = str(req.url), req.headers["authorization"], json.loads(req.content)
        return httpx.Response(200, json={"model": "gpt-5", "choices": [{"message": {"content": '{"a":1}'},
                                         "finish_reason": "stop"}], "usage": {"prompt_tokens": 1000, "completion_tokens": 2000}})
    mock(monkeypatch, openai_provider, handler)
    res = PROVIDERS["openai"].complete("sys", "hallo", model="gpt-5", json_mode=True)
    assert seen["url"] == "https://api.openai.com/v1/chat/completions"
    assert seen["auth"] == "Bearer sk-x"
    assert seen["body"]["response_format"] == {"type": "json_object"}
    assert res.cost_usd == pytest.approx(1000 / 1e6 * 1.25 + 2000 / 1e6 * 10.0)
    get_settings.cache_clear()


@pytest.mark.parametrize("status,retryable", [(429, True), (500, True), (503, True), (401, False), (400, False)])
def test_error_classification(monkeypatch, status, retryable):
    monkeypatch.setenv("GEMINI_API_KEY", "g-x")
    from app.config import get_settings
    get_settings.cache_clear()
    mock(monkeypatch, gemini_provider, lambda req: httpx.Response(status, json={"error": "x"}))
    with pytest.raises(ProviderError) as e:
        PROVIDERS["gemini"].complete("s", "p")
    assert e.value.retryable is retryable
    get_settings.cache_clear()


def test_network_errors_are_retryable(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "g-x")
    from app.config import get_settings
    get_settings.cache_clear()

    def boom(req):
        raise httpx.ConnectTimeout("t")
    mock(monkeypatch, gemini_provider, boom)
    with pytest.raises(ProviderError) as e:
        PROVIDERS["gemini"].complete("s", "p")
    assert e.value.retryable
    get_settings.cache_clear()


def test_gemini_parsing(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "g-x")
    from app.config import get_settings
    get_settings.cache_clear()

    def handler(req):
        assert req.headers["x-goog-api-key"] == "g-x"
        assert req.url.path.endswith("/models/gemini-2.5-flash:generateContent")
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "hoi"}]}, "finishReason": "STOP"}],
                                         "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5}})
    mock(monkeypatch, gemini_provider, handler)
    assert PROVIDERS["gemini"].complete("s", "p").text == "hoi"
    get_settings.cache_clear()


def test_elevenlabs_tts(monkeypatch, tmp_path):
    monkeypatch.setenv("ELEVENLABS_API_KEY", "el-x")
    from app.config import get_settings
    get_settings.cache_clear()

    def handler(req):
        assert req.headers["xi-api-key"] == "el-x"
        assert "/text-to-speech/" in req.url.path
        assert json.loads(req.content)["model_id"] == "eleven_multilingual_v2"
        return httpx.Response(200, content=b"ID3fakeaudio")
    mock(monkeypatch, elevenlabs_provider, handler)
    res = PROVIDERS["elevenlabs"].synthesize("Hallo wereld", "nl", tmp_path / "a.mp3")
    assert res.path.read_bytes() == b"ID3fakeaudio"
    assert res.cost_usd == pytest.approx(0.30 * 12 / 1000)
    get_settings.cache_clear()


def test_youtube_upload_resumable_flow(monkeypatch, tmp_path):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"0" * 1000)
    calls = []

    def handler(req):
        calls.append((req.method, str(req.url)))
        if req.method == "POST":
            meta = json.loads(req.content)
            assert meta["status"]["privacyStatus"] == "private"
            assert meta["status"]["containsSyntheticMedia"] is True
            assert req.headers["X-Upload-Content-Length"] == "1000"
            return httpx.Response(200, headers={"Location": "https://upload.example/session/1"})
        return httpx.Response(200, json={"id": "abc123"})
    mock(monkeypatch, youtube, handler)
    vid = youtube.upload_video({"access_token": "t"}, video, "Titel", "Beschrijving", ["a"], "nl")
    assert vid == "abc123"
    assert calls[0][0] == "POST" and "uploadType=resumable" in calls[0][1]
    assert calls[1] == ("PUT", "https://upload.example/session/1")
    with pytest.raises(ProviderError):
        youtube.upload_video({"access_token": "t"}, video, "T", "D", [], "nl", privacy="iedereen")


def test_local_providers(tmp_path):
    from app import media
    res = PROVIDERS["espeak"].synthesize("Dit is een test.", "nl", tmp_path / "t.mp3")
    assert media.probe(res.path)["duration"] > 0.5
    img = PROVIDERS["local_design"].generate_image("x", tmp_path / "i.png", 1080, 1920, text_overlay="مرحبا", language="ar")
    from PIL import Image
    assert Image.open(img.path).size == (1080, 1920)
