import asyncio

import httpx
import respx


def test_gpu_local_detection(client, admin):
    d = client.get("/api/gpu/local").json()
    assert d["cpu_cores"] >= 1 and d["ram_gb"] > 0 and "gpus" in d


@respx.mock(assert_all_called=False)
def test_gpu_target_comfyui_detection(client, admin, respx_mock):
    respx_mock.get("http://gpu-box:8188/system_stats").mock(return_value=httpx.Response(200, json={
        "system": {"comfyui_version": "0.9", "os": "posix", "ram_total": 64e9},
        "devices": [{"name": "cuda:0 NVIDIA GeForce RTX 4090", "type": "cuda", "vram_total": 24e9, "vram_free": 20e9}]}))
    t = client.post("/api/gpu/targets", json={"name": "Thuisserver", "kind": "lan_server",
                                              "endpoint": "http://gpu-box:8188"}).json()
    t = client.post(f"/api/gpu/targets/{t['id']}/detect").json()
    assert t["status"] == "online" and t["detected"]["best_vram_gb"] == 24.0
    prov = client.post("/api/providers", json={"name": "c", "kind": "comfyui", "base_url": "http://gpu-box:8188"}).json()
    client.post("/api/models", json={"provider_id": prov["id"], "name": "Wan 14B", "capability": "image_to_video",
                                     "min_vram_gb": 40})
    comp = client.get(f"/api/gpu/targets/{t['id']}/compatibility").json()
    wan = next(m for m in comp["models"] if m["name"] == "Wan 14B")
    assert wan["compatible"] is False and "40" in wan["reason"]


@respx.mock(assert_all_called=False)
def test_runpod_requires_confirmation(client, admin, respx_mock):
    create = respx_mock.post("https://api.runpod.io/v2/pods").mock(return_value=httpx.Response(200, json={"id": "p1"}))
    sec = client.post("/api/admin/secrets", json={"name": "runpod", "value": "rp_key_123456789"}).json()
    t = client.post("/api/gpu/targets", json={"name": "rp", "kind": "runpod", "secret_id": sec["id"]}).json()
    body = {"name": "x", "gpu_id": "NVIDIA RTX 4090"}
    assert client.post(f"/api/gpu/targets/{t['id']}/runpod/pods", json=body).status_code == 400
    assert not create.called
    r = client.post(f"/api/gpu/targets/{t['id']}/runpod/pods", json={**body, "confirm_paid": True})
    assert r.json()["id"] == "p1" and create.calls[0].request.headers["authorization"] == "Bearer rp_key_123456789"


@respx.mock(assert_all_called=False)
def test_provider_health_and_install(client, admin, respx_mock):
    respx_mock.get("http://ollama:11434/api/version").mock(return_value=httpx.Response(200, json={"version": "0.13"}))
    pull = respx_mock.post("http://ollama:11434/api/pull").mock(return_value=httpx.Response(200, json={"status": "success"}))
    prov = client.post("/api/providers", json={"name": "o", "kind": "ollama", "base_url": "http://ollama:11434"}).json()
    assert client.post(f"/api/providers/{prov['id']}/test").json()["ok"] is True
    m = client.post("/api/models", json={"provider_id": prov["id"], "name": "qwen", "capability": "text",
                                         "model_ref": "qwen3:4b"}).json()
    client.post(f"/api/models/{m['id']}/install")
    from tests.conftest import run_jobs

    run_jobs()
    assert pull.called and client.get("/api/models", params={"capability": "text"}).json()[0]["install_state"] == "installed"


def test_piper_voice_install(client, admin, respx_mock):
    from app.config import get_settings
    from app.providers.local import PIPER_VOICES_URL
    from tests.conftest import run_jobs

    base = f"{PIPER_VOICES_URL}/nl/nl_NL/pim/medium/nl_NL-pim-medium"
    respx_mock.get(base + ".onnx.json").mock(return_value=httpx.Response(200, json={"audio": {"sample_rate": 22050}}))
    respx_mock.get(base + ".onnx").mock(return_value=httpx.Response(200, content=b"onnx-bytes"))
    prov = client.post("/api/providers", json={"name": "p", "kind": "piper"}).json()
    m = client.post("/api/models", json={"provider_id": prov["id"], "name": "Pim", "capability": "tts",
                                         "model_ref": "nl_NL-pim-medium"}).json()
    client.post(f"/api/models/{m['id']}/install")
    run_jobs()
    voice = get_settings().data_dir / "piper" / "nl_NL-pim-medium.onnx"
    assert voice.read_bytes() == b"onnx-bytes" and voice.with_suffix(".onnx.json").exists()
    names = [x["name"] for x in client.get(f"/api/providers/{prov['id']}/remote-models").json()]
    assert "nl_NL-pim-medium.onnx" in names

    bad = client.post("/api/models", json={"provider_id": prov["id"], "name": "x", "capability": "tts",
                                           "model_ref": "../../etc/passwd"}).json()
    client.post(f"/api/models/{bad['id']}/install")
    run_jobs()
    assert client.get("/api/models", params={"capability": "tts"}).json()


def test_mcp_in_process(client, admin):
    from mcp import Client

    from app.mcp.server import mcp

    tok = client.post("/api/auth/tokens", json={"name": "mcp"}).json()["token"]
    import os

    os.environ["AVS_MCP_TOKEN"] = tok

    async def go():
        async with Client(mcp) as c:
            names = {t.name for t in (await c.list_tools()).tools}
            assert {"create_project", "produce_video", "export_video", "regenerate_scene"} <= names
            r = await c.call_tool("create_project", {"topic": "MCP", "duration_seconds": 6,
                                                     "script": "Hallo vanuit MCP."})
            assert not r.is_error
            pid = r.structured_content["id"]
            r = await c.call_tool("estimate_cost", {"project_id": pid})
            assert r.structured_content["total"] == 0
            r = await c.call_tool("produce_video", {"project_id": pid})
            return r.structured_content

    job = asyncio.run(go())
    del os.environ["AVS_MCP_TOKEN"]
    assert job["status"] == "queued"


def test_mcp_config_import(client, admin):
    cfg = '{"mcpServers": {"fs": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"]},' \
          ' "remote": {"type": "http", "url": "https://example.com/mcp", "headers": {"Authorization": "Bearer abc"}}}}'
    r = client.post("/api/mcp/import", json={"config": cfg}).json()
    assert sorted(r["created"]) == ["fs", "remote"]
    toml = '[mcp_servers.docs]\ncommand = "uvx"\nargs = ["docs-mcp"]\n'
    assert client.post("/api/mcp/import", json={"config": toml}).json()["created"] == ["docs"]
    servers = {s["name"]: s for s in client.get("/api/mcp/servers").json()}
    assert servers["remote"]["headers"]["Authorization"] == "••••"  # never echoed back
    assert client.get("/api/mcp/own").json()["endpoint"].endswith("/mcp")


def test_licenses_require_activation(client, admin):
    assert client.post("/api/admin/licenses", json={"customer": "X"}).status_code == 403
    client.put("/api/admin/settings", json={"values": {"license.commercial_enabled": True}})
    r = client.post("/api/admin/licenses", json={"customer": "Klant", "seats": 2}).json()
    v = client.post("/api/admin/licenses/verify", json={"key": r["key"]}).json()
    assert v["valid"] and v["payload"]["seats"] == 2
    client.post(f"/api/admin/licenses/{r['id']}/revoke")
    assert client.post("/api/admin/licenses/verify", json={"key": r["key"]}).json()["valid"] is False


def test_update_request(client, admin):
    assert client.post("/api/admin/updates", json={"action": "update", "version": "v1.2.3"}).status_code == 200
    assert client.post("/api/admin/updates", json={"action": "update", "version": "$(rm -rf /)"}).status_code == 400
    st = client.get("/api/admin/system").json()
    assert st["tools"]["ffmpeg"]
