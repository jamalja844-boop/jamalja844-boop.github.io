# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""WebSocket-hub voor realtime dashboards. Berichten bevatten alleen een gebeurtenistype en id's;
de browser haalt de details zelf op met de rechten van de ingelogde gebruiker."""
import asyncio
import json

from fastapi import WebSocket


class Hub:
    def __init__(self):
        self.clients: set[WebSocket] = set()
        self.loop: asyncio.AbstractEventLoop | None = None

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.loop = asyncio.get_running_loop()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket):
        self.clients.discard(ws)

    async def _send_all(self, msg: str):
        for ws in list(self.clients):
            try:
                await ws.send_text(msg)
            except Exception:
                self.clients.discard(ws)

    def publish(self, event: str, **data):
        """Veilig aan te roepen vanuit synchrone request-threads."""
        if not self.loop or not self.clients:
            return
        msg = json.dumps({"event": event, **data}, default=str)
        try:
            asyncio.run_coroutine_threadsafe(self._send_all(msg), self.loop)
        except RuntimeError:
            pass


hub = Hub()
