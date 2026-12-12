"""End-to-end tests van de orchestrator: echte FFmpeg/eSpeak-productie, goedkeuringen, kosten en retries."""
import pytest

from app.config import get_settings
from app.providers.registry import PROVIDERS
from tests.conftest import login
from tests.fakes import SCRIPT, FakeLLM


@pytest.fixture
def fake_llm(monkeypatch):
    def install(**kw):
        fake = FakeLLM(**kw)
        monkeypatch.setitem(PROVIDERS, "fake", fake)
        return fake
    return install


def setup_project(client, **overrides):
    ch = client.post("/api/channels", json={"name": "Clean Tips", "niche": "schoonmaak", "language": "nl"}).json()
    body = {"channel_id": ch["id"], "title": "Badkamer schoon", "topic": "badkamer snel schoonmaken",
            "language": "nl", "video_format": "short", "target_duration_sec": 12, "budget_usd": 5.0,
            "manual_script": SCRIPT}
    body.update(overrides)
    r = client.post("/api/projects", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def start(client, project_id):
    r = client.post(f"/api/projects/{project_id}/runs")
    assert r.status_code == 201, r.text
    return client.get(f"/api/runs/{r.json()['id']}").json()


def steps(run):
    return {s["agent"]: s for s in run["steps"]}


def test_full_local_pipeline_then_export_only(client, sync_queue):
    login(client)
    p = setup_project(client)
    run = start(client, p["id"])
    st = steps(run)
    assert run["status"] == "awaiting_approval"
    for k in ("script-writer", "storyboard", "image-generation", "voice-over", "video-generation", "video-editing",
              "thumbnail", "youtube-seo", "quality-control"):
        assert st[k]["status"] == "completed", (k, st[k]["error"])
    assert st["youtube-strategy"]["status"] == "skipped"  # geen LLM -> eerlijk overgeslagen
    assert st["publishing"]["status"] == "awaiting_approval"
    video = st["video-editing"]["output"]
    assert (video["width"], video["height"]) == (1080, 1920) and video["has_audio"]
    assert st["quality-control"]["output"]["passed"] is True
    assert "AI" in st["youtube-seo"]["output"]["description"]

    arts = client.get(f"/api/projects/{p['id']}/artifacts").json()
    vid = next(a for a in arts if a["kind"] == "video")
    f = client.get(vid["url"])
    assert f.status_code == 200 and f.headers["content-type"] == "video/mp4" and len(f.content) > 10000

    appr = client.get("/api/approvals").json()
    assert len(appr) == 1 and appr[0]["kind"] == "publish" and appr[0]["payload"]["privacy"] == "private"
    # Openbaar zonder bevestiging wordt geweigerd
    r = client.post(f"/api/approvals/{appr[0]['id']}/approve", json={"privacy": "public"})
    assert r.status_code == 400
    r = client.post(f"/api/approvals/{appr[0]['id']}/approve", json={"export_only": True})
    assert r.status_code == 200
    run = client.get(f"/api/runs/{run['id']}").json()
    assert run["status"] == "completed"
    assert steps(run)["publishing"]["output"]["published"] is False
    assert steps(run)["analytics"]["status"] == "skipped"
    assert client.get(f"/api/projects/{p['id']}").json()["spent_usd"] == 0.0


def test_publish_without_oauth_fails_honestly(client, sync_queue):
    login(client)
    p = setup_project(client)
    start(client, p["id"])
    a = client.get("/api/approvals").json()[0]
    client.post(f"/api/approvals/{a['id']}/approve", json={"privacy": "private"})
    run = client.get(f"/api/projects/{p['id']}/runs").json()[0]
    assert run["status"] == "failed" and "niet gekoppeld" in run["error"]


def test_paid_llm_requires_cost_approval(client, sync_queue, fake_llm):
    fake = fake_llm()
    login(client)
    p = setup_project(client, manual_script=None, model_selection={"llm": "fake:fake-1"},
                      video_format="long", target_duration_sec=15)
    est = client.get(f"/api/projects/{p['id']}/estimate").json()
    assert est["total_usd"] > 0
    run = start(client, p["id"])
    assert run["status"] == "awaiting_approval" and fake.calls == 0  # niets uitgegeven vóór goedkeuring
    cost = next(a for a in client.get("/api/approvals").json() if a["kind"] == "cost")
    assert cost["amount_usd"] > 0
    client.post(f"/api/approvals/{cost['id']}/approve", json={})
    run = client.get(f"/api/runs/{run['id']}").json()
    st = steps(run)
    assert st["youtube-strategy"]["status"] == "completed" and st["youtube-strategy"]["cost_usd"] > 0
    assert st["script-writer"]["output"]["method"] == "llm"
    assert st["youtube-seo"]["output"]["title"] == "Badkamer schoon in 10 minuten test"  # < > verwijderd
    assert st["video-editing"]["output"]["width"] == 1920
    proj = client.get(f"/api/projects/{p['id']}").json()
    assert 0 < proj["spent_usd"] <= proj["approved_budget_usd"]
    summary = client.get("/api/costs/summary").json()
    assert summary["month_spent_usd"] == pytest.approx(proj["spent_usd"])


def test_reject_cost_cancels_run(client, sync_queue, fake_llm):
    fake = fake_llm()
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"})
    run = start(client, p["id"])
    cost = client.get("/api/approvals").json()[0]
    client.post(f"/api/approvals/{cost['id']}/reject", json={"note": "te duur"})
    assert client.get(f"/api/runs/{run['id']}").json()["status"] == "cancelled"
    assert fake.calls == 0


def test_project_budget_cap(client, sync_queue, fake_llm):
    fake_llm()
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"}, budget_usd=0.001)
    run = start(client, p["id"])
    assert run["status"] == "failed" and "projectbudget" in run["error"].lower()


def test_monthly_budget_cap(client, sync_queue, fake_llm, monkeypatch):
    fake_llm()
    monkeypatch.setattr(get_settings(), "monthly_budget_usd", 0.0001)
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"})
    run = start(client, p["id"])
    cost = client.get("/api/approvals").json()[0]
    client.post(f"/api/approvals/{cost['id']}/approve", json={})
    run = client.get(f"/api/runs/{run['id']}").json()
    assert run["status"] == "failed" and "Maandbudget" in run["error"]


def test_retry_on_transient_errors(client, sync_queue, fake_llm):
    fake = fake_llm(fail_times=2, retryable=True)
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"}, agents_enabled=["youtube-strategy"])
    run = start(client, p["id"])
    client.post(f"/api/approvals/{client.get('/api/approvals').json()[0]['id']}/approve", json={})
    run = client.get(f"/api/runs/{run['id']}").json()
    assert steps(run)["youtube-strategy"]["attempts"] == 3
    assert steps(run)["youtube-strategy"]["status"] == "completed"
    assert any("opnieuw" in e["message"] for e in run["events"])
    assert fake.calls >= 3


def test_non_retryable_error_fails_and_retry_endpoint(client, sync_queue, fake_llm):
    fake = fake_llm(fail_times=1, retryable=False)
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"}, agents_enabled=["youtube-strategy"])
    run = start(client, p["id"])
    client.post(f"/api/approvals/{client.get('/api/approvals').json()[0]['id']}/approve", json={})
    run = client.get(f"/api/runs/{run['id']}").json()
    assert run["status"] == "failed" and steps(run)["youtube-strategy"]["attempts"] == 1
    assert client.post(f"/api/runs/{run['id']}/retry").status_code == 200
    run = client.get(f"/api/runs/{run['id']}").json()
    assert steps(run)["youtube-strategy"]["status"] == "completed"
    assert run["status"] == "awaiting_approval"  # wacht weer op publicatie
    assert fake.calls >= 2


def test_invalid_json_is_repaired(client, sync_queue, fake_llm):
    fake = fake_llm(bad_json_once=True)
    login(client)
    p = setup_project(client, model_selection={"llm": "fake:fake-1"}, agents_enabled=["youtube-strategy"])
    start(client, p["id"])
    client.post(f"/api/approvals/{client.get('/api/approvals').json()[0]['id']}/approve", json={})
    run = client.get(f"/api/projects/{p['id']}/runs").json()[0]
    assert run["status"] == "awaiting_approval"
    assert fake.calls >= 2  # eerste antwoord ongeldig, daarna reparatie


def test_arabic_long_video(client, sync_queue):
    login(client)
    p = setup_project(client, language="ar", video_format="long", target_duration_sec=10,
                      manual_script="مرحبا بكم. اليوم نتعلم تنظيف المطبخ بسرعة. تابعونا للمزيد.")
    run = start(client, p["id"])
    st = steps(run)
    assert st["video-editing"]["status"] == "completed", st["video-editing"]["error"]
    assert "الذكاء الاصطناعي" in st["youtube-seo"]["output"]["description"]


def test_cancel_and_single_active_run(client, sync_queue):
    login(client)
    p = setup_project(client)
    run = start(client, p["id"])
    assert client.post(f"/api/projects/{p['id']}/runs").status_code == 409
    assert client.put(f"/api/projects/{p['id']}", json={"channel_id": p["channel_id"], "title": "x",
                                                         "topic": "xyz"}).status_code == 409
    assert client.post(f"/api/runs/{run['id']}/cancel").status_code == 200
    assert client.get("/api/approvals").json() == []


def test_validation(client):
    login(client)
    ch = client.post("/api/channels", json={"name": "C"}).json()
    base = {"channel_id": ch["id"], "title": "t", "topic": "onderwerp"}
    assert client.post("/api/projects", json={**base, "language": "fr"}).status_code == 400
    assert client.post("/api/projects", json={**base, "target_duration_sec": 600}).status_code == 400
    assert client.post("/api/projects", json={**base, "agents_enabled": ["hacker"]}).status_code == 400
    assert client.post("/api/projects", json={**base, "model_selection": {"llm": "nep:x"}}).status_code == 400


def test_agents_and_skills_listed(client):
    login(client)
    agents = client.get("/api/agents").json()
    assert len(agents) == 16 and all(a["has_skill"] for a in agents)
    assert "Script Writer" in client.get("/api/agents/script-writer/skill").json()["skill"]
    status = client.get("/api/system/status").json()
    assert status["ffmpeg"] and status["skills_loaded"] == 16


def test_mcp_tools_registered():
    import asyncio

    from app.mcp_server import mcp
    names = {t.name for t in asyncio.run(mcp.list_tools())}
    assert {"list_channels", "create_project", "start_run", "run_status", "pending_approvals"} <= names
    assert not any("approve" in n and n != "pending_approvals" for n in names)
