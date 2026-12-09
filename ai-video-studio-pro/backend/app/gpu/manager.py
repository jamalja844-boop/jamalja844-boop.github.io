"""GPU Manager: hardware detection (local + remote) and GPU cloud provider APIs.

RunPod: REST API v2 (https://api.runpod.io/v2) - v1 is retired on 2026-11-15.
Vast.ai: https://console.vast.ai/api/v0
"""

from __future__ import annotations

import asyncio
import json
import platform
import shutil
from typing import Any

import httpx
import psutil

from app.pipeline.media import run_cmd

RUNPOD_API = "https://api.runpod.io/v2"
VAST_API = "https://console.vast.ai/api/v0"


async def detect_local() -> dict[str, Any]:
    vm = psutil.virtual_memory()
    du = psutil.disk_usage(".")
    info: dict[str, Any] = {
        "hostname": platform.node(),
        "os": f"{platform.system()} {platform.release()}",
        "cpu": platform.processor() or platform.machine(),
        "cpu_cores": psutil.cpu_count(logical=True),
        "ram_gb": round(vm.total / 1e9, 1),
        "ram_free_gb": round(vm.available / 1e9, 1),
        "disk_free_gb": round(du.free / 1e9, 1),
        "gpus": [],
    }
    if shutil.which("nvidia-smi"):
        try:
            out = await run_cmd(["nvidia-smi", "--query-gpu=name,memory.total,memory.free,driver_version,utilization.gpu",
                                 "--format=csv,noheader,nounits"], timeout=15)
            for line in out.strip().splitlines():
                name, total, free, driver, util = [x.strip() for x in line.split(",")]
                info["gpus"].append({"vendor": "nvidia", "name": name, "vram_gb": round(float(total) / 1024, 1),
                                     "vram_free_gb": round(float(free) / 1024, 1), "driver": driver,
                                     "utilization": float(util)})
        except Exception as e:  # noqa: BLE001
            info["gpu_error"] = str(e)
    elif shutil.which("rocm-smi"):
        try:
            out = await run_cmd(["rocm-smi", "--showproductname", "--showmeminfo", "vram", "--json"], timeout=15)
            for card, d in json.loads(out).items():
                total = int(d.get("VRAM Total Memory (B)", 0))
                used = int(d.get("VRAM Total Used Memory (B)", 0))
                info["gpus"].append({"vendor": "amd", "name": d.get("Card series", card),
                                     "vram_gb": round(total / 1e9, 1), "vram_free_gb": round((total - used) / 1e9, 1)})
        except Exception as e:  # noqa: BLE001
            info["gpu_error"] = str(e)
    elif platform.system() == "Darwin" and platform.machine() == "arm64":
        # Apple Silicon: unified memory, usable by MPS backends (ComfyUI, Ollama).
        info["gpus"].append({"vendor": "apple", "name": "Apple Silicon (MPS)", "vram_gb": info["ram_gb"],
                             "unified_memory": True})
    info["best_vram_gb"] = max((g.get("vram_gb", 0) for g in info["gpus"]), default=0)
    return info


async def detect_comfyui(base_url: str, token: str | None = None) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    async with httpx.AsyncClient(timeout=8, headers=headers) as c:
        r = await c.get(f"{base_url.rstrip('/')}/system_stats")
        r.raise_for_status()
    data = r.json()
    gpus = []
    for d in data.get("devices", []):
        if d.get("type") in ("cuda", "mps", "xpu", "rocm") or "cuda" in str(d.get("name", "")).lower():
            gpus.append({"name": d.get("name"), "vram_gb": round((d.get("vram_total") or 0) / 1e9, 1),
                         "vram_free_gb": round((d.get("vram_free") or 0) / 1e9, 1), "type": d.get("type")})
    sysinfo = data.get("system", {})
    return {"comfyui_version": sysinfo.get("comfyui_version"), "os": sysinfo.get("os"),
            "ram_gb": round((sysinfo.get("ram_total") or 0) / 1e9, 1), "gpus": gpus,
            "best_vram_gb": max((g["vram_gb"] for g in gpus), default=0)}


async def detect_ollama(base_url: str) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=8) as c:
        v = (await c.get(f"{base_url.rstrip('/')}/api/version")).json()
        ps = (await c.get(f"{base_url.rstrip('/')}/api/ps")).json()
    return {"ollama_version": v.get("version"), "loaded_models": [m.get("name") for m in ps.get("models", [])]}


# ------------------------------------------------------------------ RunPod v2

class RunPod:
    def __init__(self, api_key: str):
        self.h = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    async def _get(self, path: str, **params) -> dict:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.get(f"{RUNPOD_API}{path}", headers=self.h, params=params or None)
        if r.status_code >= 400:
            raise RuntimeError(f"RunPod {path}: {r.status_code} {r.text[:300]}")
        return r.json()

    async def balance(self) -> dict:
        return await self._get("/billing/balance")

    async def gpu_types(self) -> list[dict]:
        data = await self._get("/catalog/gpus")
        items = data.get("gpus", data if isinstance(data, list) else [])
        return items

    async def pods(self) -> list[dict]:
        out, cursor = [], None
        while True:
            data = await self._get("/pods", **({"cursor": cursor} if cursor else {}))
            out += data.get("pods", [])
            pg = data.get("pagination") or {}
            if not pg.get("hasNextPage"):
                return out
            cursor = pg.get("nextCursor")

    async def create_pod(self, *, name: str, image: str, gpu_id: str, gpu_count: int = 1, ports: list[str],
                         env: dict | None = None, cloud: str = "SECURE") -> dict:
        body = {"name": name, "image": image, "gpu": {"id": gpu_id, "count": gpu_count}, "ports": ports,
                "env": env or {}, "cloud": cloud}
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(f"{RUNPOD_API}/pods", headers=self.h, json=body)
        if r.status_code >= 400:
            raise RuntimeError(f"RunPod create pod: {r.status_code} {r.text[:400]}")
        return r.json()

    async def action(self, pod_id: str, action: str) -> dict:
        if action not in ("start", "stop", "restart", "terminate"):
            raise ValueError("invalid action")
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(f"{RUNPOD_API}/pods/{pod_id}/action", headers=self.h, json={"action": action})
        if r.status_code >= 400:
            raise RuntimeError(f"RunPod action: {r.status_code} {r.text[:300]}")
        return r.json() if r.content else {}


# ------------------------------------------------------------------ Vast.ai

class VastAI:
    def __init__(self, api_key: str):
        self.h = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    async def offers(self, min_vram_gb: float = 16, max_dph: float = 2.0, limit: int = 20) -> list[dict]:
        query = {"verified": {"eq": True}, "rentable": {"eq": True}, "gpu_ram": {"gte": min_vram_gb * 1000},
                 "dph_total": {"lte": max_dph}, "order": [["dph_total", "asc"]], "type": "on-demand", "limit": limit}
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(f"{VAST_API}/bundles/", headers=self.h, json=query)
        if r.status_code >= 400:
            raise RuntimeError(f"Vast.ai offers: {r.status_code} {r.text[:300]}")
        return [{"id": o.get("id"), "gpu_name": o.get("gpu_name"), "num_gpus": o.get("num_gpus"),
                 "vram_gb": round((o.get("gpu_ram") or 0) / 1000, 1), "dph_total": o.get("dph_total"),
                 "reliability": o.get("reliability2"), "location": o.get("geolocation")}
                for o in r.json().get("offers", [])]

    async def instances(self) -> list[dict]:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.get(f"{VAST_API}/instances/", headers=self.h)
        if r.status_code >= 400:
            raise RuntimeError(f"Vast.ai instances: {r.status_code} {r.text[:300]}")
        return r.json().get("instances", [])


def compatibility(models: list[dict], vram_gb: float) -> list[dict]:
    out = []
    for m in models:
        need = m.get("min_vram_gb") or 0
        out.append({**m, "compatible": vram_gb >= need if need else True,
                    "reason": "" if (not need or vram_gb >= need) else f"Vereist {need} GB VRAM, beschikbaar {vram_gb} GB"})
    return out


async def detect_target(kind: str, endpoint: str, api_key: str | None) -> dict[str, Any]:
    if kind == "local":
        return await detect_local()
    if kind in ("lan_server", "custom"):
        result: dict[str, Any] = {}
        errors = []
        for fn in (detect_comfyui, ):
            try:
                result.update(await fn(endpoint, api_key))
            except Exception as e:  # noqa: BLE001
                errors.append(f"ComfyUI: {e}")
        if not result:
            try:
                result.update(await detect_ollama(endpoint))
            except Exception as e:  # noqa: BLE001
                errors.append(f"Ollama: {e}")
        if errors and not result:
            raise RuntimeError("; ".join(errors))
        return result
    if kind == "runpod":
        if not api_key:
            raise RuntimeError("RunPod API-sleutel ontbreekt")
        rp = RunPod(api_key)
        bal, pods = await asyncio.gather(rp.balance(), rp.pods())
        return {"balance": bal, "pods": [{"id": p.get("id"), "name": p.get("name"), "status": p.get("status"),
                                          "gpu": p.get("gpu")} for p in pods]}
    if kind == "vastai":
        if not api_key:
            raise RuntimeError("Vast.ai API-sleutel ontbreekt")
        return {"instances": await VastAI(api_key).instances()}
    return {}
