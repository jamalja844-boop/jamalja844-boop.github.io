import json
import tomllib

import pytest

from cleanbusiness import MCP_NAME, mcp_config, runners, storage


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("CLEAN_CONFIG_DIR", str(tmp_path / "conf"))
    monkeypatch.setenv("CLEAN_NO_KEYRING", "1")
    return tmp_path


def test_token_storage_file_fallback(isolated):
    where = storage.save_token("cbp_test")
    assert "bestand" in where and storage.get_token() == "cbp_test"
    storage.delete_token()
    assert storage.get_token() is None


def test_codex_overrides_are_valid_toml():
    args = runners.codex_args("codex", {"id": 7, "tools": ["get_customers", "create_quotation"], "model": "gpt-x"},
                              "/tmp/w", "/tmp/o")
    assert args[:2] == ["codex", "exec"] and args[-1] == "-"
    assert "--ignore-user-config" in args and "--ephemeral" in args and args[args.index("--sandbox") + 1] == "read-only"
    assert "--dangerously-bypass-approvals-and-sandbox" not in args
    doc = "\n".join(args[i + 1] for i, a in enumerate(args) if a == "-c")
    cfg = tomllib.loads(doc)["mcp_servers"][MCP_NAME]
    assert cfg["env"]["CLEAN_COMMAND_ID"] == "7"
    assert cfg["enabled_tools"] == ["get_customers", "create_quotation"]
    assert cfg["default_tools_approval_mode"] == "approve"
    assert args[args.index("-m") + 1] == "gpt-x"


def test_codex_refuses_api_key_login(monkeypatch):
    monkeypatch.setattr(runners, "find_codex", lambda: "codex")
    monkeypatch.setattr(runners, "codex_login_kind", lambda exe: ("api_key", "Logged in using an API key"))
    with pytest.raises(runners.RunError, match="geen API-sleutel"):
        runners.run_codex({"id": 1, "tools": [], "text": "x", "instructions": "y"})


def test_claude_desktop_merge_keeps_other_entries(isolated, monkeypatch):
    cfg = isolated / "claude_desktop_config.json"
    cfg.write_text(json.dumps({"mcpServers": {"ander": {"command": "x"}}, "theme": "dark"}))
    monkeypatch.setattr(mcp_config, "claude_desktop_config", lambda: cfg)
    r = mcp_config.install("claude-desktop")
    assert r["ok"] and r["gewijzigd"] and r["reservekopie"]
    data = json.loads(cfg.read_text())
    assert data["theme"] == "dark" and data["mcpServers"]["ander"] == {"command": "x"}
    assert data["mcpServers"][MCP_NAME]["args"][-2:] == ["mcp", "serve"]
    assert "cbp_" not in cfg.read_text()                               # sleutel nooit in de configuratie
    assert mcp_config.install("claude-desktop")["gewijzigd"] is False   # idempotent
    r = mcp_config.uninstall("claude-desktop")
    assert r["gewijzigd"] and MCP_NAME not in json.loads(cfg.read_text())["mcpServers"]
    assert "ander" in json.loads(cfg.read_text())["mcpServers"]


def test_claude_desktop_refuses_foreign_entry_and_bad_json(isolated, monkeypatch):
    cfg = isolated / "claude_desktop_config.json"
    monkeypatch.setattr(mcp_config, "claude_desktop_config", lambda: cfg)
    cfg.write_text(json.dumps({"mcpServers": {MCP_NAME: {"command": "iets-anders"}}}))
    assert mcp_config.install("claude-desktop")["ok"] is False
    assert mcp_config.uninstall("claude-desktop")["ok"] is False
    assert json.loads(cfg.read_text())["mcpServers"][MCP_NAME]["command"] == "iets-anders"
    cfg.write_text("{kapot")
    assert mcp_config.install("claude-desktop")["ok"] is False and cfg.read_text() == "{kapot"


def test_https_required_for_remote_server():
    from cleanbusiness.api import _check_url
    _check_url("http://localhost:8000")
    _check_url("https://office.example.nl")
    with pytest.raises(ValueError):
        _check_url("http://office.example.nl")
