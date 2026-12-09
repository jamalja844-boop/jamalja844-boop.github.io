"""Cost estimation and budget guard for paid providers / GPU rental."""

from __future__ import annotations

import math
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.settings_store import get_setting
from app.models import AIModel, GPUTarget, Job, Project, Provider
from app.pipeline.planner import target_scene_count

STEPS = ("script", "image", "video", "tts", "music", "transcribe", "upscale")


def model_for(db: Session, project: Project, step: str) -> AIModel | None:
    mid = (project.pipeline or {}).get(step)
    if not mid:
        return None
    m = db.get(AIModel, mid)
    return m if m and m.enabled else None


def unit_cost(model: AIModel, *, calls: int = 1, seconds: float = 0, chars: int = 0, images: int = 0) -> float:
    c = model.cost_per_unit or 0
    match model.cost_unit:
        case "second":
            return c * seconds
        case "minute":
            return c * seconds / 60
        case "image":
            return c * (images or calls)
        case "1k_chars":
            return c * chars / 1000
        case _:
            return c * calls


def gpu_cost(db: Session, model: AIModel, calls: int) -> float:
    prov = db.get(Provider, model.provider_id)
    if not prov or not prov.gpu_target_id:
        return 0.0
    gpu = db.get(GPUTarget, prov.gpu_target_id)
    if not gpu or not gpu.hourly_cost:
        return 0.0
    sec_per_call = float((model.params or {}).get("est_seconds_per_call", 90))
    return gpu.hourly_cost * calls * sec_per_call / 3600


def estimate_project(db: Session, project: Project) -> dict:
    scenes = project.scenes or []
    n = len(scenes) or target_scene_count(project.duration_seconds)
    total_s = sum(s.duration_seconds for s in scenes) if scenes else project.duration_seconds
    chars = sum(len(s.narration) for s in scenes) if scenes else int(project.duration_seconds * 15)
    lines = []

    def add(step: str, model: AIModel | None, **kw):
        if not model:
            return
        api = unit_cost(model, **kw)
        gpu = gpu_cost(db, model, kw.get("calls", 1))
        lines.append({"step": step, "model": model.name, "api_cost": round(api, 4), "gpu_cost": round(gpu, 4),
                      "total": round(api + gpu, 4), "units": kw})

    add("script", model_for(db, project, "script"), calls=1 if n <= 20 else 1 + math.ceil(n / 15))
    video_m = model_for(db, project, "video")
    image_m = model_for(db, project, "image")
    if image_m and (not video_m or video_m.capability != "text_to_video"):
        add("image", image_m, calls=n, images=n)
    if video_m:
        clips = sum(math.ceil(s.duration_seconds / max(1, video_m.max_clip_seconds)) for s in scenes) if scenes \
            else math.ceil(total_s / max(1, video_m.max_clip_seconds))
        add("video", video_m, calls=clips, seconds=total_s)
    add("tts", model_for(db, project, "tts"), calls=n, chars=chars, seconds=total_s)
    if (project.options or {}).get("music", True):
        add("music", model_for(db, project, "music"), calls=1, seconds=total_s)
    add("transcribe", model_for(db, project, "transcribe"), calls=n, seconds=total_s)
    if project.resolution == "4k":
        add("upscale", model_for(db, project, "upscale"), calls=1, seconds=total_s)
    total = round(sum(line["total"] for line in lines), 4)
    return {"total": total, "currency": "USD", "lines": lines, "scenes": n, "seconds": total_s}


def month_spent(db: Session) -> float:
    start = datetime.now(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return float(db.scalar(select(func.coalesce(func.sum(Job.cost_actual), 0)).where(Job.created_at >= start)) or 0)


def check_budget(db: Session, project: Project, estimate: float) -> tuple[bool, str]:
    """Paid work may only start inside approved limits (project budget AND monthly limit)."""
    if estimate <= 0:
        return True, "Geen kosten"
    if estimate > (project.budget_limit or 0):
        return False, (f"Geschatte kosten ${estimate:.2f} zijn hoger dan het goedgekeurde projectbudget "
                       f"${project.budget_limit:.2f}. Keur een budget goed om te starten.")
    monthly = float(get_setting(db, "budget.monthly_limit") or 0)
    spent = month_spent(db)
    if spent + estimate > monthly:
        return False, (f"Maandlimiet ${monthly:.2f} zou worden overschreden (al besteed ${spent:.2f}, "
                       f"deze taak ${estimate:.2f}). Verhoog de limiet in Admin > Budget.")
    return True, "Binnen limieten"
