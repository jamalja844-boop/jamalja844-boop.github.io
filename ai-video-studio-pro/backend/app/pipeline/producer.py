"""Automatic video production pipeline.

Steps (each checkpointed in the DB so an interrupted job resumes where it stopped):
  plan -> per scene: voice -> visual (image / video) -> clip -> music -> subtitles -> export MP4
"""

from __future__ import annotations

import shutil
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AIModel, Job, Project, Provider, Scene
from app.pipeline import assembler, media
from app.pipeline.costs import estimate_project, model_for, unit_cost
from app.pipeline.planner import headline, plan_storyboard, project_seed, storyboard_from_script, visual_prompt
from app.providers.base import BaseProvider, Capability, GenRequest, GenResult, ProviderError
from app.providers.registry import instantiate


class Cancelled(Exception):
    pass


def data_dir() -> Path:
    return get_settings().data_dir


def rel(p: Path) -> str:
    try:
        return str(p.resolve().relative_to(data_dir().resolve()))
    except ValueError:
        return str(p)


def absolute(p: str | None) -> Path | None:
    if not p:
        return None
    path = Path(p)
    return path if path.is_absolute() else data_dir() / path


def project_dir(project: Project) -> Path:
    d = get_settings().projects_dir / project.id
    d.mkdir(parents=True, exist_ok=True)
    return d


class JobContext:
    def __init__(self, db: Session, job: Job, heartbeat: Callable[[], None] | None = None):
        self.db = db
        self.job = job
        self._heartbeat = heartbeat

    def log(self, message: str, level: str = "info") -> None:
        from app.models import JobLog

        self.db.add(JobLog(job_id=self.job.id, level=level, message=message[:4000]))
        self.db.commit()

    def progress(self, step: str, value: float) -> None:
        self.db.refresh(self.job)
        if self.job.cancel_requested:
            raise Cancelled()
        self.job.step = step
        self.job.progress = round(max(0.0, min(1.0, value)), 4)
        self.job.heartbeat_at = datetime.now(UTC)
        self.db.commit()
        if self._heartbeat:
            self._heartbeat()

    def checkpoint(self, key: str, value=True) -> None:
        cp = dict(self.job.checkpoint or {})
        cp[key] = value
        self.job.checkpoint = cp
        self.db.commit()

    def done(self, key: str) -> bool:
        return bool((self.job.checkpoint or {}).get(key))

    def add_cost(self, project: Project, amount: float) -> None:
        if amount <= 0:
            return
        self.job.cost_actual = (self.job.cost_actual or 0) + amount
        project.cost_actual = (project.cost_actual or 0) + amount
        self.db.commit()
        if project.budget_limit and project.cost_actual > project.budget_limit + 1e-9:
            raise ProviderError(f"Projectbudget overschreden (${project.cost_actual:.2f} > "
                                f"${project.budget_limit:.2f}); taak gestopt", retryable=False)


async def call_model(ctx: JobContext, project: Project, model: AIModel, req: GenRequest, **cost_units) -> GenResult:
    provider = ctx.db.get(Provider, model.provider_id)
    if not provider or not provider.enabled:
        raise ProviderError(f"Provider voor model {model.name} is uitgeschakeld", retryable=False)
    inst: BaseProvider = instantiate(ctx.db, provider, model)
    req.out_dir.mkdir(parents=True, exist_ok=True)
    res = await inst.generate(req)
    cost = res.cost or unit_cost(model, **cost_units)
    ctx.add_cost(project, cost)
    return res


def fallback_model(db: Session, kind: str, capability: str) -> AIModel | None:
    """The always-available local fallback models created at bootstrap (FFmpeg / espeak)."""
    from sqlalchemy import select

    return db.scalar(select(AIModel).join(Provider).where(Provider.kind == kind, AIModel.capability == capability,
                                                         AIModel.enabled.is_(True), Provider.enabled.is_(True)))


def local_voice(db: Session, language: str) -> AIModel | None:
    """An installed Piper voice for the project language, preferred over the eSpeak robot voice."""
    from sqlalchemy import select

    lang = (language or "nl").split("-")[0].lower()
    voices = db.scalars(select(AIModel).join(Provider).where(
        Provider.kind == "piper", Provider.enabled.is_(True), AIModel.enabled.is_(True),
        AIModel.capability == "tts", AIModel.install_state == "installed").order_by(AIModel.created_at)).all()
    return next((v for v in voices if v.model_ref.split("_")[0] == lang), None)


# ---------------------------------------------------------------- plan

async def plan(ctx: JobContext, project: Project, force: bool = False) -> None:
    if project.scenes and not force:
        ctx.log(f"Storyboard bestaat al ({len(project.scenes)} scènes); overslaan")
        return
    ctx.progress("script", 0.02)
    llm_model = model_for(ctx.db, project, "script")
    out = project_dir(project) / "plan"
    out.mkdir(exist_ok=True)
    if llm_model:
        provider = ctx.db.get(Provider, llm_model.provider_id)
        llm = instantiate(ctx.db, provider, llm_model)
        ctx.log(f"Script en storyboard genereren met {llm_model.name}")
        board = await plan_storyboard(project, llm, out)
        ctx.add_cost(project, unit_cost(llm_model, calls=1))
    else:
        ctx.log("Geen tekstmodel gekozen: eigen script wordt in scènes verdeeld")
        board = storyboard_from_script(project)
    for s in list(project.scenes):
        ctx.db.delete(s)
    ctx.db.flush()
    base_seed = project_seed(project)
    for i, s in enumerate(board["scenes"]):
        ctx.db.add(Scene(project_id=project.id, index=i, title=s["title"], narration=s["narration"],
                         visual_prompt=s["visual_prompt"], camera=s["camera"],
                         duration_seconds=s["duration_seconds"], seed=base_seed + i))
    if board.get("title") and project.title.startswith("Nieuw project"):
        project.title = board["title"][:300]
    project.storyboard = {"generated_at": datetime.now(UTC).isoformat(), "scene_count": len(board["scenes"])}
    ctx.db.commit()
    ctx.db.refresh(project)
    ctx.log(f"Storyboard klaar: {len(project.scenes)} scènes")


# ---------------------------------------------------------------- scenes

def scene_dir(project: Project, scene: Scene) -> Path:
    d = project_dir(project) / "scenes" / f"{scene.index:03d}"
    d.mkdir(parents=True, exist_ok=True)
    return d


async def gen_voice(ctx: JobContext, project: Project, scene: Scene) -> None:
    if not scene.narration.strip():
        scene.audio_file, scene.audio_seconds = None, 0
        return
    model = model_for(ctx.db, project, "tts")
    if not model:
        if not (project.options or {}).get("voice", True):
            return
        model = local_voice(ctx.db, project.language)
        if model is None:
            model = fallback_model(ctx.db, "espeak", "tts")
            if model and scene.index == 0:
                ctx.log("Robotstem (eSpeak): installeer een Piper-stem bij AI-modellen voor een natuurlijke stem",
                        "warning")
        if not model:
            return
    d = scene_dir(project, scene)
    voice = (project.options or {}).get("voice_id", "")
    res = await call_model(ctx, project, model, GenRequest(
        capability=Capability.tts, out_dir=d / "voice", prompt=scene.narration, voice=voice,
        language=project.language, seed=scene.seed), calls=1, chars=len(scene.narration))
    scene.audio_file = rel(res.file)
    scene.audio_seconds = await media.duration(res.file)
    # The scene must be long enough for its narration.
    scene.duration_seconds = round(max(scene.duration_seconds, scene.audio_seconds + 0.6), 2)
    ctx.db.commit()


async def gen_visual(ctx: JobContext, project: Project, scene: Scene) -> None:
    d = scene_dir(project, scene)
    gw, gh = media.generation_size(project.aspect_ratio, int((project.options or {}).get("gen_base", 832)))
    prompt = visual_prompt(project, scene)
    video_m = model_for(ctx.db, project, "video")
    image_m = model_for(ctx.db, project, "image")
    seconds = scene.duration_seconds
    char_ref = absolute((project.character or {}).get("reference_image"))
    extra = {"reference_image": str(char_ref) if char_ref else None, "card_text": scene.title or scene.narration}

    async def make_image() -> Path:
        src = absolute(scene.source_image)
        if src and src.exists():
            return src
        m = image_m or fallback_model(ctx.db, "ffmpeg_local", "text_to_image")
        if not m:
            raise ProviderError("Geen beeldmodel beschikbaar", retryable=False)
        res = await call_model(ctx, project, m, GenRequest(
            capability=Capability.text_to_image, out_dir=d / "image", prompt=prompt, width=gw, height=gh,
            seed=scene.seed, extra=extra), calls=1, images=1)
        scene.image_file = rel(res.file)
        ctx.db.commit()
        return res.file

    # Video-to-video: user supplied footage restyled by a v2v model.
    src_video = absolute(scene.source_video)
    if src_video and video_m and video_m.capability == "video_to_video":
        res = await call_model(ctx, project, video_m, GenRequest(
            capability=Capability.video_to_video, out_dir=d / "video", prompt=prompt, input_video=src_video,
            width=gw, height=gh, seconds=seconds, fps=project.fps, seed=scene.seed, extra=extra),
            calls=1, seconds=seconds)
        scene.video_file = rel(res.file)
        ctx.db.commit()
        return
    if src_video and src_video.exists():
        scene.video_file = rel(src_video)
        ctx.db.commit()
        return

    if video_m and video_m.capability in ("text_to_video", "image_to_video"):
        n = assembler.clips_needed(seconds, video_m.max_clip_seconds)
        per = seconds / n
        clips: list[Path] = []
        start_image = await make_image() if video_m.capability == "image_to_video" else None
        for k in range(n):
            ctx.progress(ctx.job.step, ctx.job.progress)  # heartbeat + cancel check
            req = GenRequest(capability=Capability(video_m.capability), out_dir=d / "video" / f"part{k}",
                             prompt=prompt, width=gw, height=gh, seconds=min(per, video_m.max_clip_seconds),
                             fps=int((video_m.params or {}).get("fps", 16)), seed=scene.seed + k * 1000,
                             input_image=start_image, extra=extra)
            res = await call_model(ctx, project, video_m, req, calls=1, seconds=req.seconds)
            clips.append(res.file)
            if video_m.capability == "image_to_video" and k + 1 < n:
                # Continuity: next clip starts from the last frame of this one.
                start_image = await assembler.last_frame(res.file, d / "video" / f"part{k}" / "last.png")
        out = await assembler.chain_clips(clips, d / "video" / "scene_raw.mp4")
        scene.video_file = rel(out)
        ctx.db.commit()
        return

    # No AI video model: animate the (AI or fallback) still image with FFmpeg Ken Burns motion.
    img = await make_image()
    kb = fallback_model(ctx.db, "ffmpeg_local", "image_to_video")
    if not kb:
        raise ProviderError("FFmpeg-fallback niet geconfigureerd", retryable=False)
    res = await call_model(ctx, project, kb, GenRequest(
        capability=Capability.image_to_video, out_dir=d / "video", input_image=img, width=gw, height=gh,
        seconds=seconds, fps=project.fps, seed=scene.seed))
    scene.video_file = rel(res.file)
    ctx.db.commit()


async def build_clip(ctx: JobContext, project: Project, scene: Scene) -> None:
    d = scene_dir(project, scene)
    w, h = media.output_size("1080p" if project.resolution == "4k" else project.resolution, project.aspect_ratio)
    out = await assembler.normalize_clip(absolute(scene.video_file), absolute(scene.audio_file),
                                         scene.duration_seconds, w, h, project.fps, d / "clip.mp4")
    scene.clip_file = rel(out)
    ctx.db.commit()


async def produce_scene(ctx: JobContext, project: Project, scene: Scene, parts: set[str] | None = None) -> None:
    parts = parts or {"voice", "visual", "clip"}
    scene.status, scene.error = "running", None
    ctx.db.commit()
    try:
        if "voice" in parts:
            await gen_voice(ctx, project, scene)
        if "visual" in parts:
            await gen_visual(ctx, project, scene)
        if "clip" in parts or "visual" in parts or "voice" in parts:
            await build_clip(ctx, project, scene)
        scene.status = "done"
        ctx.db.commit()
    except Cancelled:
        scene.status = "pending"
        ctx.db.commit()
        raise
    except Exception as e:
        scene.status, scene.error = "failed", str(e)[:2000]
        ctx.db.commit()
        raise


# ---------------------------------------------------------------- assemble

async def assemble(ctx: JobContext, project: Project) -> Path:
    scenes = [s for s in project.scenes if s.clip_file]
    missing = [s.index + 1 for s in project.scenes if not s.clip_file]
    if missing:
        raise ProviderError(f"Scènes zonder clip: {missing}", retryable=False)
    pdir = project_dir(project)
    exp = pdir / "export"
    exp.mkdir(exist_ok=True)
    ctx.progress("montage", 0.9)
    ctx.log(f"Montage van {len(scenes)} scènes")
    joined = await assembler.concat_clips([absolute(s.clip_file) for s in scenes], exp / "joined.mp4")
    total = await media.duration(joined)
    opts = project.options or {}

    music = None
    if opts.get("music", True):
        mm = model_for(ctx.db, project, "music")
        music_file = absolute(opts.get("music_file"))
        if music_file and music_file.exists():
            music = music_file
        elif mm:
            ctx.progress("muziek", 0.92)
            mood = opts.get("music_prompt") or f"{project.style} instrumental background music, no vocals"
            res = await call_model(ctx, project, mm, GenRequest(
                capability=Capability.music, out_dir=exp / "music", prompt=mood, seconds=min(total, 300)),
                calls=1, seconds=total)
            music = res.file

    srt = None
    sub_mode = opts.get("subtitles", "burn")
    if sub_mode in ("burn", "soft"):
        ctx.progress("ondertiteling", 0.94)
        stt = model_for(ctx.db, project, "transcribe")
        timeline, t = [], 0.0
        for s in scenes:
            entry = {"start": t, "narration": s.narration, "speech_seconds": s.audio_seconds}
            if stt and s.audio_file:
                res = await call_model(ctx, project, stt, GenRequest(
                    capability=Capability.transcribe, out_dir=exp / "stt", input_audio=absolute(s.audio_file),
                    language=project.language), calls=1, seconds=s.audio_seconds)
                entry["segments"] = res.segments
            timeline.append(entry)
            t += s.duration_seconds
        cues = assembler.subtitle_cues(timeline)
        if cues:
            srt = assembler.write_srt(cues, exp / "subtitles.srt")

    ctx.progress("export", 0.96)
    target = media.output_size("4k", project.aspect_ratio) if project.resolution == "4k" else None
    safe_title = "".join(c if c.isalnum() or c in "-_" else "_" for c in project.title)[:60] or "video"
    final = exp / f"{safe_title}_{project.resolution}.mp4"
    await assembler.final_mix(joined, final, music=music, music_volume=float(opts.get("music_volume", 0.25)),
                              srt=srt, burn_subtitles=sub_mode == "burn", target_size=target, total_seconds=total)
    if project.resolution == "4k" and model_for(ctx.db, project, "upscale"):
        up_m = model_for(ctx.db, project, "upscale")
        ctx.log(f"AI-upscaling naar 4K met {up_m.name}")
        w, h = media.output_size("4k", project.aspect_ratio)
        res = await call_model(ctx, project, up_m, GenRequest(
            capability=Capability.upscale, out_dir=exp / "upscale", input_video=final, width=w, height=h, scale=2),
            calls=1, seconds=total)
        shutil.move(res.file, final)
    joined.unlink(missing_ok=True)
    project.output_file = rel(final)
    project.status = "done"
    ctx.db.commit()
    ctx.log(f"Export klaar: {final.name} ({total:.1f}s)")
    return final


# ---------------------------------------------------------------- job entry points

async def run_produce(ctx: JobContext, project: Project) -> None:
    project.status = "producing"
    project.cost_estimate = estimate_project(ctx.db, project)["total"]
    ctx.db.commit()
    if not ctx.done("plan"):
        await plan(ctx, project, force=bool(ctx.job.payload.get("replan")))
        ctx.checkpoint("plan")
    ctx.db.refresh(project)
    scenes = list(project.scenes)
    for i, scene in enumerate(scenes):
        key = f"scene:{scene.id}"
        if ctx.done(key) and scene.clip_file and absolute(scene.clip_file).exists():
            continue
        if scene.locked and scene.clip_file and absolute(scene.clip_file).exists():
            ctx.checkpoint(key)
            continue
        ctx.progress(f"scène {i + 1}/{len(scenes)}", 0.05 + 0.85 * i / max(1, len(scenes)))
        ctx.log(f"Scène {i + 1}/{len(scenes)}: {scene.title or headline(scene.narration) or 'zonder tekst'}")
        await produce_scene(ctx, project, scene)
        ctx.checkpoint(key)
    await assemble(ctx, project)
    ctx.progress("klaar", 1.0)


async def run_plan(ctx: JobContext, project: Project) -> None:
    await plan(ctx, project, force=True)
    project.status = "storyboard"
    ctx.db.commit()
    ctx.progress("klaar", 1.0)


async def run_scene(ctx: JobContext, project: Project) -> None:
    scene = ctx.db.get(Scene, ctx.job.payload["scene_id"])
    if not scene or scene.project_id != project.id:
        raise ProviderError("Scène niet gevonden", retryable=False)
    parts = set(ctx.job.payload.get("parts") or ["voice", "visual", "clip"])
    ctx.progress(f"scène {scene.index + 1}", 0.1)
    await produce_scene(ctx, project, scene, parts)
    if ctx.job.payload.get("reassemble") and all(s.clip_file for s in project.scenes):
        await assemble(ctx, project)
    ctx.progress("klaar", 1.0)


async def run_export(ctx: JobContext, project: Project) -> None:
    await assemble(ctx, project)
    ctx.progress("klaar", 1.0)


HANDLERS: dict[str, Callable[[JobContext, Project], Awaitable[None]]] = {
    "produce": run_produce,
    "plan": run_plan,
    "scene": run_scene,
    "export": run_export,
}
