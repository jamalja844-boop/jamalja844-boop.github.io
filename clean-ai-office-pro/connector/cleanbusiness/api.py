"""HTTP-client naar de CLEAN BUSINESS PRO-server. Alleen uitgaande verbindingen."""
import httpx

from . import VERSION, storage


class NotPaired(RuntimeError):
    pass


class ApiError(RuntimeError):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def server_url() -> str:
    url = storage.load_config().get("server_url")
    if not url:
        raise NotPaired("Deze pc is nog niet gekoppeld. Gebruik: CleanAIConnector pair --server <adres> --code <koppelcode>")
    return url.rstrip("/")


def _check_url(url: str) -> None:
    u = httpx.URL(url)
    local = u.host in ("localhost", "127.0.0.1", "::1")
    if u.scheme != "https" and not local:
        raise ValueError("Gebruik https:// voor een server buiten deze pc (de verbinding moet versleuteld zijn)")


class Client:
    def __init__(self, url: str | None = None, token: str | None = None, timeout: float = 30):
        self.url = (url or server_url()).rstrip("/")
        _check_url(self.url)
        self.token = token or storage.get_token()
        if not self.token:
            raise NotPaired("Geen koppelsleutel gevonden op deze pc. Koppel opnieuw met een koppelcode.")
        self.http = httpx.Client(timeout=timeout, headers={"Authorization": f"Bearer {self.token}",
                                                            "User-Agent": f"CleanAIConnector/{VERSION}"})

    def _req(self, method: str, path: str, command_id: int | None = None, **kw):
        headers = {"X-Clean-Command": str(command_id)} if command_id else {}
        r = self.http.request(method, self.url + path, headers=headers, **kw)
        if r.status_code >= 400:
            try:
                detail = r.json().get("detail", r.text)
            except ValueError:
                detail = r.text
            raise ApiError(r.status_code, str(detail))
        return r.json()

    def get(self, path, **kw):
        return self._req("GET", path, **kw)

    def post(self, path, json=None, **kw):
        return self._req("POST", path, json=json or {}, **kw)

    # --- MCP-functies
    def tools(self, command_id: int | None = None) -> dict:
        return self.get("/api/agent/tools", command_id=command_id)

    def call(self, name: str, arguments: dict, command_id: int | None = None) -> dict:
        return self.post(f"/api/agent/tools/{name}", {"arguments": arguments or {}}, command_id=command_id)["result"]


def pair(url: str, code: str, hostname: str, os_name: str) -> dict:
    _check_url(url)
    r = httpx.post(url.rstrip("/") + "/api/connector/pair", timeout=30,
                   json={"code": code, "hostname": hostname, "os": os_name, "version": VERSION})
    if r.status_code >= 400:
        try:
            raise ApiError(r.status_code, r.json().get("detail", r.text))
        except ValueError:
            raise ApiError(r.status_code, r.text)
    return r.json()
