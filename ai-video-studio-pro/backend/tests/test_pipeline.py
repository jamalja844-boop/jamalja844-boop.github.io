"""End-to-end production tests. AI providers are exercised against protocol-accurate mocks of their HTTP APIs;
FFmpeg, espeak and PostgreSQL are real."""

import json
import subprocess
from pathlib import Path

import httpx
import respx

from app.config import get_settings
from tests.conftest import run_jobs

SCRIPT = "Eerste zin van de video.\n\nTweede deel met meer tekst.\n\nHet einde."


def make_mp4(path: Path, seconds: float = 2, size: str = "320x180") -> bytes:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=d={seconds}:s={size}:r=16",
                    "-pix_fmt", "yuv420p", str(path)], check=True)
    return path.read_bytes()


def make_png(path: Path) -> bytes:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=512x288", "-frames:v", "1",
                    str(path)], check=True)
    return path.read_bytes()


def probe(path: Path) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def output_path(project: dict) -> Path:
    return get_settings().data_dir / project["output_file"]


def test_produce_with_local_fallbacks(client, admin):
    p = client.post("/api/projects", json={"title": "Lokaal", "topic": "test", "script": SCRIPT, "duration_seconds": 9,
                                           "resolution": "720p", "options": {"subtitles": "soft", "music": False}}).json()
    job = client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "produce"}).json()
    assert job["status"] == "queued"
    # Waiting job: the UI is told its queue position and that no worker has checked in yet.
    live = client.get(f"/api/projects/{p['id']}").json()["last_job"]
    assert live["queue_position"] == 1 and live["workers_online"] == 0 and live["typical_seconds"] is None
    assert run_jobs() == 1
    job = client.get(f"/api/jobs/{job['id']}").json()
    assert job["status"] == "succeeded", job
    assert job["workers_online"] == 1 and job["queue_position"] is None
    assert job["typical_seconds"] > 0
    assert job["recent_logs"][-1]["message"].startswith("Export klaar"), job["recent_logs"]
    p = client.get(f"/api/projects/{p['id']}").json()
    assert p["status"] == "done" and len(p["scenes"]) == 3
    info = probe(output_path(p))
    kinds = sorted(s["codec_type"] for s in info["streams"])
    assert kinds == ["audio", "subtitle", "video"]
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    assert (v["width"], v["height"]) == (1280, 720)
    assert abs(float(info["format"]["duration"]) - sum(s["duration_seconds"] for s in p["scenes"])) < 0.5
    # signed file URL works, tampered does not
    assert client.get(p["output_url"]).status_code == 200
    assert client.get(p["output_url"].replace("sig=", "sig=0")).status_code == 403


def _add_provider(client, kind, base_url, models, is_paid=False):
    prov = client.post("/api/providers", json={"name": kind, "kind": kind, "base_url": base_url,
                                               "is_paid": is_paid}).json()
    ids = {}
    for m in models:
        r = client.post("/api/models", json={"provider_id": prov["id"], **m})
        assert r.status_code == 201, r.text
        ids[m["capability"]] = r.json()["id"]
    return prov, ids


@respx.mock(assert_all_called=False)
def test_ai_pipeline_ollama_and_comfyui(client, admin, tmp_path, respx_mock):
    storyboard = {"title": "Zeeleeuwen", "scenes": [
        {"title": "Intro", "narration": "Zeeleeuwen spelen in de golven.", "visual_prompt": "sea lions playing in waves",
         "camera": "wide shot", "duration_seconds": 4},
        {"title": "Slot", "narration": "De zon zakt in zee.", "visual_prompt": "sunset over the ocean",
         "camera": "slow pan", "duration_seconds": 4}]}
    chat = respx_mock.post("http://ollama:11434/api/chat").mock(return_value=httpx.Response(
        200, json={"message": {"role": "assistant", "content": "```json\n" + json.dumps(storyboard) + "\n```"}}))
    video = make_mp4(tmp_path / "clip.mp4")
    prompts = []

    def queue(request):
        prompts.append(json.loads(request.content)["prompt"])
        return httpx.Response(200, json={"prompt_id": f"pid{len(prompts)}", "number": len(prompts)})

    respx_mock.post("http://comfy:8188/prompt").mock(side_effect=queue)
    respx_mock.get(url__regex=r"http://comfy:8188/history/.*").mock(side_effect=lambda req: httpx.Response(200, json={
        req.url.path.split("/")[-1]: {"status": {"status_str": "success", "completed": True}, "outputs": {
            "11": {"images": [{"filename": "avs_video_00001_.mp4", "subfolder": "avs", "type": "output"}],
                   "animated": [True]}}}}))
    respx_mock.get("http://comfy:8188/view").mock(return_value=httpx.Response(200, content=video))

    _, llm = _add_provider(client, "ollama", "http://ollama:11434", [{"name": "llama", "capability": "text",
                                                                     "model_ref": "llama3.2"}])
    _, vid = _add_provider(client, "comfyui", "http://comfy:8188", [{"name": "Wan T2V", "capability": "text_to_video",
                                                                    "model_ref": "wan21_t2v", "params": {"workflow": "wan21_t2v"},
                                                                    "max_clip_seconds": 3}])
    p = client.post("/api/projects", json={
        "topic": "zeeleeuwen", "duration_seconds": 8, "resolution": "720p", "aspect_ratio": "16:9",
        "character": {"name": "Sammy", "description": "a young sea lion with a white spot"},
        "pipeline": {"script": llm["text"], "video": vid["text_to_video"]},
        "options": {"subtitles": "burn", "music": False}}).json()
    client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "produce"})
    run_jobs()
    p = client.get(f"/api/projects/{p['id']}").json()
    assert p["status"] == "done", client.get("/api/jobs").json()[0]
    assert chat.called and [s["narration"] for s in p["scenes"]] == [s["narration"] for s in storyboard["scenes"]]
    # >= 2 clips per scene because max_clip_seconds=3 and scenes are >= 4 s; workflow filled correctly
    assert len(prompts) >= 4
    wf = prompts[0]
    assert wf["5"]["inputs"]["text"].startswith("sea lions playing in waves")
    assert (wf["7"]["inputs"]["length"] - 1) % 4 == 0 and wf["7"]["inputs"]["width"] % 16 == 0
    assert isinstance(wf["8"]["inputs"]["seed"], int) and wf["1"]["inputs"]["unet_name"].endswith(".safetensors")
    assert probe(output_path(p))["streams"][0]["codec_name"] == "h264"


def test_budget_guard_blocks_paid_models(client, admin):
    _, ids = _add_provider(client, "replicate", "https://api.replicate.com/v1",
                           [{"name": "paid video", "capability": "text_to_video", "model_ref": "x/y",
                             "cost_per_unit": 0.10, "cost_unit": "second"}], is_paid=True)
    p = client.post("/api/projects", json={"topic": "t", "script": SCRIPT, "duration_seconds": 10,
                                           "pipeline": {"video": ids["text_to_video"]}}).json()
    est = client.get(f"/api/projects/{p['id']}/estimate").json()
    assert est["total"] == 1.0
    job = client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "produce"}).json()
    assert job["status"] == "awaiting_approval" and "budget" in job["error"]
    assert run_jobs() == 0  # nothing paid starts
    r = client.post(f"/api/projects/{p['id']}/budget", json={"max_usd": 5}).json()
    assert r["approved"] is False and "Maandlimiet" in r["reason"]  # monthly limit still 0
    client.put("/api/admin/settings", json={"values": {"budget.monthly_limit": 20}})
    r = client.post(f"/api/projects/{p['id']}/budget", json={"max_usd": 5}).json()
    assert r["approved"] is True
    assert client.get(f"/api/jobs/{job['id']}").json()["status"] == "queued"


def test_failed_job_resumes_from_checkpoint(client, admin, db, monkeypatch):
    from app.pipeline import producer

    p = client.post("/api/projects", json={"topic": "t", "script": SCRIPT, "duration_seconds": 9, "resolution": "720p",
                                           "options": {"music": False, "subtitles": "none"}}).json()
    real = producer.produce_scene
    calls = []

    async def flaky(ctx, project, scene, parts=None):
        calls.append(scene.index)
        if scene.index == 1 and calls.count(1) == 1:
            raise producer.ProviderError("GPU out of memory", retryable=False)
        return await real(ctx, project, scene, parts)

    monkeypatch.setattr(producer, "produce_scene", flaky)
    job = client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "produce"}).json()
    run_jobs()
    j = client.get(f"/api/jobs/{job['id']}").json()
    assert j["status"] == "failed" and "out of memory" in j["error"]
    client.post(f"/api/jobs/{job['id']}/resume")
    run_jobs()
    assert client.get(f"/api/jobs/{job['id']}").json()["status"] == "succeeded"
    assert calls == [0, 1, 1, 2]  # scene 0 was not regenerated after resume


def test_stale_running_job_is_requeued(db):
    from datetime import UTC, datetime, timedelta

    from app.models import Job, JobStatus
    from app.worker import requeue_stale

    j = Job(kind="export", status=JobStatus.running, heartbeat_at=datetime.now(UTC) - timedelta(hours=1))
    db.add(j)
    db.commit()
    assert requeue_stale(db) == 1
    db.refresh(j)
    assert j.status == JobStatus.queued


def test_scene_edit_and_regenerate(client, admin):
    p = client.post("/api/projects", json={"topic": "t", "script": SCRIPT, "duration_seconds": 9, "resolution": "720p",
                                           "options": {"music": False}}).json()
    client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "produce"})
    run_jobs()
    p = client.get(f"/api/projects/{p['id']}").json()
    sc = p["scenes"][1]
    s2 = client.patch(f"/api/projects/{p['id']}/scenes/{sc['id']}", json={"narration": "Nieuwe tekst."}).json()
    assert s2["status"] == "pending" and s2["audio_file"] is None
    client.post(f"/api/projects/{p['id']}/jobs", json={"kind": "scene", "scene_id": sc["id"], "parts": ["voice"]})
    run_jobs()
    p2 = client.get(f"/api/projects/{p['id']}").json()
    assert p2["scenes"][1]["status"] == "done" and p2["scenes"][1]["narration"] == "Nieuwe tekst."
    assert p2["output_file"]
    # Without an image model the title is drawn on the card, so renaming a scene must redraw its image.
    s3 = client.patch(f"/api/projects/{p['id']}/scenes/{sc['id']}", json={"title": "Tip 1: magnetron"}).json()
    assert s3["status"] == "pending" and s3["image_file"] is None and s3["audio_file"]


def test_validation(client, admin):
    assert client.post("/api/projects", json={"topic": "x", "duration_seconds": 901}).status_code == 400
    assert client.post("/api/projects", json={"topic": "x", "resolution": "8k"}).status_code == 400
    m = client.get("/api/models", params={"capability": "tts"}).json()[0]
    r = client.post("/api/projects", json={"topic": "x", "pipeline": {"video": m["id"]}})
    assert r.status_code == 400 and "past niet" in r.json()["detail"]
