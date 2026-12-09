"""ComfyUI server (local or on a GPU host). Runs API-format workflows (FLUX, Wan, LTX-Video, upscalers...).

Routes used (ComfyUI server.py): POST /prompt, GET /history/{id}, GET /view, POST /upload/image,
GET /system_stats, GET /object_info, GET /models/{folder}.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from pathlib import Path

import httpx

from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError
from app.providers.templating import fill

WORKFLOW_DIR = Path(__file__).resolve().parents[2] / "workflows"

BUILTIN_WORKFLOWS = {
    "flux_t2i": ("FLUX.1 tekst-naar-beeld", Capability.text_to_image),
    "wan21_t2v": ("Wan 2.1 tekst-naar-video (1.3B)", Capability.text_to_video),
    "wan21_i2v": ("Wan 2.1 beeld-naar-video (14B 480p)", Capability.image_to_video),
    "ltxv_t2v": ("LTX-Video tekst-naar-video", Capability.text_to_video),
    # Light enough for laptop/integrated GPUs (e.g. AMD Radeon 890M with ROCm on Windows).
    "sdxl_turbo_t2i": ("SDXL-Turbo tekst-naar-beeld (snel, licht)", Capability.text_to_image),
    "ltxv_i2v": ("LTX-Video beeld-naar-video (licht)", Capability.image_to_video),
    "esrgan_upscale_image": ("Real-ESRGAN beeld-upscale", Capability.upscale),
}


def load_builtin_workflow(name: str) -> dict:
    path = WORKFLOW_DIR / f"{name}.json"
    if not path.exists():
        raise ProviderError(f"Unknown workflow '{name}'", retryable=False)
    return json.loads(path.read_text())


def frames_for(seconds: float, fps: int, step: int = 4) -> int:
    """Wan/LTX need length = 4k+1 (Wan) or 8k+1 (LTX) frames."""
    n = max(1, round(seconds * fps))
    return ((n - 1) // step) * step + 1


class ComfyUIProvider(BaseProvider):
    kind = "comfyui"
    label = "ComfyUI"
    description = "Voert ComfyUI-workflows uit: FLUX, Wan 2.x, LTX-Video, upscalers. Lokaal of op een GPU-server."
    capabilities = {Capability.text_to_image, Capability.text_to_video, Capability.image_to_video,
                    Capability.video_to_video, Capability.upscale, Capability.music}
    default_base_url = "http://localhost:8188"
    model_fields = [
        {"key": "workflow", "label": "Ingebouwde workflow", "type": "select", "options": list(BUILTIN_WORKFLOWS)},
        {"key": "workflow_json", "label": "Eigen workflow (API-formaat JSON)", "type": "json"},
        {"key": "overrides", "label": "Standaardwaarden voor placeholders", "type": "json"},
    ]

    def _headers(self):
        return {"Authorization": f"Bearer {self.ctx.api_key}"} if self.ctx.api_key else {}

    async def health(self):
        try:
            async with httpx.AsyncClient(timeout=8, headers=self._headers()) as c:
                r = await c.get(f"{self.base_url}/system_stats")
                r.raise_for_status()
            data = r.json()
            devices = data.get("devices", [])
            return {"ok": True, "detail": f"ComfyUI {data.get('system', {}).get('comfyui_version', '')}",
                    "devices": devices}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "detail": f"Niet bereikbaar: {e}"}

    async def list_models(self):
        out = []
        async with httpx.AsyncClient(timeout=15, headers=self._headers()) as c:
            for folder in ("checkpoints", "diffusion_models", "text_encoders", "vae", "upscale_models", "loras"):
                r = await c.get(f"{self.base_url}/models/{folder}")
                if r.status_code == 200:
                    out += [{"name": n, "folder": folder} for n in r.json()]
        return out

    def _workflow(self) -> dict:
        p = self.ctx.model_params
        if p.get("workflow_json"):
            wf = p["workflow_json"]
            return json.loads(wf) if isinstance(wf, str) else wf
        return load_builtin_workflow(p.get("workflow") or self.ctx.model_ref)

    def _frame_step(self) -> int:
        p = self.ctx.model_params
        if p.get("frame_step"):
            return int(p["frame_step"])
        return 8 if "ltx" in str(p.get("workflow") or self.ctx.model_ref).lower() else 4

    async def _upload(self, c: httpx.AsyncClient, path: Path) -> str:
        with path.open("rb") as f:
            r = await c.post(f"{self.base_url}/upload/image", files={"image": (path.name, f)},
                             data={"overwrite": "true", "type": "input"})
        if r.status_code >= 400:
            raise ProviderError(f"ComfyUI upload failed: {r.text[:300]}")
        d = r.json()
        return f"{d['subfolder']}/{d['name']}" if d.get("subfolder") else d["name"]

    async def generate(self, req: GenRequest) -> GenResult:
        self.check_capability(req)
        timeout = float(self.ctx.config.get("timeout", 3600))
        async with httpx.AsyncClient(timeout=60, headers=self._headers()) as c:
            values = {
                "prompt": req.prompt, "negative_prompt": req.negative_prompt or self.ctx.model_params.get(
                    "negative_prompt", "blurry, low quality, distorted, watermark, text"),
                "width": req.width, "height": req.height, "seed": req.seed or int(time.time()) % 2**31,
                "fps": req.fps, "frames": frames_for(req.seconds, req.fps, self._frame_step()),
                "seconds": req.seconds,
            }
            values.update(self.ctx.model_params.get("overrides") or {})
            values.update(req.extra.get("overrides") or {})
            if req.input_image:
                values["input_image"] = await self._upload(c, req.input_image)
            if req.input_video:
                values["input_video"] = await self._upload(c, req.input_video)
            prompt = fill(self._workflow(), values)
            client_id = uuid.uuid4().hex
            try:
                r = await c.post(f"{self.base_url}/prompt", json={"prompt": prompt, "client_id": client_id})
            except httpx.HTTPError as e:
                raise ProviderError(f"ComfyUI niet bereikbaar: {e}") from e
            if r.status_code >= 400:
                raise ProviderError(f"ComfyUI weigerde workflow: {r.text[:800]}", retryable=False)
            prompt_id = r.json()["prompt_id"]
            deadline = time.monotonic() + timeout
            while True:
                if time.monotonic() > deadline:
                    raise ProviderError("ComfyUI timeout")
                h = await c.get(f"{self.base_url}/history/{prompt_id}")
                hist = h.json().get(prompt_id) if h.status_code == 200 else None
                if hist:
                    status = hist.get("status", {})
                    if status.get("status_str") == "error":
                        msgs = [m for m in status.get("messages", []) if m[0] == "execution_error"]
                        raise ProviderError(f"ComfyUI execution error: {json.dumps(msgs)[:800]}", retryable=False)
                    if status.get("completed", True) and hist.get("outputs"):
                        break
                await asyncio.sleep(2)
            files = []
            for node_out in hist["outputs"].values():
                for items in node_out.values():
                    if isinstance(items, list):
                        files += [i for i in items if isinstance(i, dict) and "filename" in i]
            if not files:
                raise ProviderError("ComfyUI gaf geen uitvoerbestanden terug", retryable=False)
            want_video = req.capability in (Capability.text_to_video, Capability.image_to_video,
                                            Capability.video_to_video)
            exts = (".mp4", ".webm", ".mov", ".mkv", ".gif") if want_video else (
                (".flac", ".mp3", ".wav", ".ogg") if req.capability == Capability.music else (".png", ".jpg", ".webp"))
            chosen = next((f for f in files if f["filename"].lower().endswith(exts)), files[-1])
            v = await c.get(f"{self.base_url}/view", params={"filename": chosen["filename"],
                            "subfolder": chosen.get("subfolder", ""), "type": chosen.get("type", "output")},
                            timeout=600)
            if v.status_code >= 400:
                raise ProviderError(f"ComfyUI /view failed {v.status_code}")
            out = req.out_dir / f"comfy_{prompt_id[:8]}{Path(chosen['filename']).suffix}"
            out.write_bytes(v.content)
            return GenResult(file=out, meta={"prompt_id": prompt_id, "values": {k: values[k] for k in ("seed", "frames")}})
