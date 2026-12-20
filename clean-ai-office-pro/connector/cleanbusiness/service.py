"""De connectordienst: hartslag, dashboard-acties uitvoeren en opdrachten uit de wachtrij verwerken.

Alleen uitgaande HTTPS-verbindingen naar de eigen server; er wordt geen poort op deze pc geopend.
Eén opdracht tegelijk; de server zorgt (met lease) dat een opdracht nooit twee keer wordt uitgevoerd.
"""
import logging
import platform
import socket
import threading
import time

from . import VERSION, mcp_config, runners, storage
from .api import ApiError, Client
from .detect import detect_all, providers

log = logging.getLogger("cleanbusiness")
HEARTBEAT = 20
POLL = 5


class Service:
    def __init__(self, client: Client | None = None):
        self.client = client or Client()
        self.cfg = storage.load_config()
        self.ollama_url = self.cfg.get("ollama_url") or "http://localhost:11434"
        self.detection: dict = {}
        self.stop = threading.Event()
        self.busy = threading.Lock()

    def refresh(self) -> dict:
        self.detection = detect_all(self.ollama_url)
        return self.detection

    def heartbeat(self) -> dict:
        return self.client.post("/api/connector/heartbeat", {
            "detection": self.detection, "providers": providers(self.detection), "version": VERSION,
            "hostname": socket.gethostname()})

    def do_action(self, a: dict) -> None:
        name = a["action"]
        log.info("Actie uit dashboard: %s", name)
        try:
            if name == "check":
                res = {"ok": True, "detectie": self.refresh()}
            elif name == "connect_codex":
                res = runners.connect_codex()
                self.refresh()
            elif name == "check_ollama":
                res = {"ok": True, **self.refresh()["ollama"]}
            elif name.startswith("install_mcp_"):
                res = mcp_config.install(name.removeprefix("install_mcp_").replace("_", "-"))
                self.refresh()
            elif name.startswith("uninstall_mcp_"):
                res = mcp_config.uninstall(name.removeprefix("uninstall_mcp_").replace("_", "-"))
                self.refresh()
            else:
                res = {"ok": False, "melding": "Onbekende actie"}
        except Exception as e:  # noqa: BLE001
            res = {"ok": False, "melding": f"Fout: {e}"}
        self.client.post(f"/api/connector/actions/{a['id']}/result",
                         {"status": "gereed" if res.get("ok") else "mislukt", "result": res})

    def run_command(self, cmd: dict) -> None:
        log.info("Opdracht %s (%s, %s)", cmd["id"], cmd["provider"], cmd["agent_key"])
        try:
            if cmd["provider"] == "codex":
                answer = runners.run_codex(cmd)
            elif cmd["provider"] == "ollama":
                answer, _ = runners.run_ollama(cmd, self.client, self.ollama_url, self.cfg.get("ollama_model", ""))
            else:
                raise runners.RunError(f"Provider {cmd['provider']} wordt niet door deze pc uitgevoerd")
            body = {"status": "gereed", "result": answer[:20000]}
        except Exception as e:  # noqa: BLE001
            body = {"status": "mislukt", "error": str(e)[:4000]}
        for attempt in range(5):  # resultaat afleveren; server is idempotent
            try:
                self.client.post(f"/api/connector/commands/{cmd['id']}/result", body)
                return
            except ApiError as e:
                if e.status in (404, 409):
                    log.warning("Resultaat niet geaccepteerd: %s", e.detail)
                    return
            except Exception:  # noqa: BLE001
                time.sleep(2 ** attempt)

    def heartbeat_loop(self) -> None:
        last_detect = 0.0
        while not self.stop.is_set():
            try:
                if time.time() - last_detect > 300:
                    self.refresh()
                    last_detect = time.time()
                hb = self.heartbeat()
                for a in hb.get("acties", []):
                    self.do_action(a)
            except ApiError as e:
                if e.status == 401:
                    log.error("Koppeling ingetrokken of ongeldig: %s", e.detail)
                    self.stop.set()
                    return
                log.warning("Server meldt: %s", e.detail)
            except Exception as e:  # noqa: BLE001
                log.warning("Server niet bereikbaar: %s", e)
            self.stop.wait(HEARTBEAT)

    def work_loop(self) -> None:
        while not self.stop.is_set():
            provs = providers(self.detection)
            cmd = None
            if provs:
                try:
                    cmd = self.client.post("/api/connector/claim", {"providers": provs}).get("command")
                except Exception as e:  # noqa: BLE001
                    log.debug("claim: %s", e)
            if cmd:
                with self.busy:
                    self.run_command(cmd)
                continue
            self.stop.wait(POLL)

    def run_forever(self) -> None:
        log.info("CleanAIConnector %s op %s (%s) verbonden met %s", VERSION, socket.gethostname(), platform.platform(), self.client.url)
        self.refresh()
        t = threading.Thread(target=self.heartbeat_loop, daemon=True)
        t.start()
        try:
            self.work_loop()
        except KeyboardInterrupt:
            self.stop.set()
