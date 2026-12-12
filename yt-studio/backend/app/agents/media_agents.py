"""Beeld, voice-over, videogeneratie, montage en thumbnail."""
from __future__ import annotations

from pathlib import Path

from .. import media
from ..providers.registry import resolve
from .base import Agent, AgentContext


def scenes(ctx: AgentContext) -> list[dict]:
    return ctx.outputs["storyboard"]["scenes"]


class ImageGenerationAgent(Agent):
    key = "image-generation"
    name = "Image Generation Agent"
    description = "Maakt per scène een beeld in het juiste formaat (lokale ontwerpkaarten of een AI-beeldmodel)."
    capability = "image"

    def estimate(self, ctx):
        provider, model = resolve("image", ctx.selection("image"))
        return provider.estimate_image(model, len(scenes(ctx)))

    def run(self, ctx):
        provider, model = resolve("image", ctx.selection("image"))
        w, h = ctx.size
        style = ctx.outputs["storyboard"].get("style", "")
        out = []
        for i, sc in enumerate(scenes(ctx), 1):
            path = ctx.project_dir / "images" / f"scene_{i:02d}.png"
            prompt = f"{sc['visual_prompt']}. Style: {style}. Cinematic, high detail, no text, no logos."
            res = provider.generate_image(prompt, path, w, h, model=model, text_overlay=sc.get("on_screen_text"),
                                          language=ctx.language)
            if res.cost_usd:
                ctx.record_cost(provider.name, res.meta.get("model", model or ""), res.cost_usd, res.units)
            a = ctx.save_artifact("image", path, "image/png", scene=i)
            out.append({"scene": i, "artifact_id": a.id, "path": a.path})
            ctx.log("info", f"Beeld scène {i}/{len(scenes(ctx))} klaar", None)
        ctx.step.provider = provider.name
        return {"provider": provider.name, "images": out}


class VoiceOverAgent(Agent):
    key = "voice-over"
    name = "Voice-over Agent"
    description = "Spreekt elke scène in en meet de exacte duur voor synchronisatie."
    capability = "tts"

    def estimate(self, ctx):
        provider, model = resolve("tts", ctx.selection("tts"))
        return provider.estimate_tts(model, sum(len(s["narration"]) for s in scenes(ctx)))

    def run(self, ctx):
        provider, model = resolve("tts", ctx.selection("tts"))
        parts, durations = [], []
        for i, sc in enumerate(scenes(ctx), 1):
            path = ctx.project_dir / "audio" / f"scene_{i:02d}.mp3"
            res = provider.synthesize(sc["narration"], ctx.language, path, model=model)
            if res.cost_usd:
                ctx.record_cost(provider.name, model or provider.model(None, "tts").id, res.cost_usd, res.units)
            durations.append(round(media.probe(path)["duration"], 3))
            parts.append(path)
        full = media.concat_audio(parts, ctx.project_dir / "audio" / "voiceover.mp3")
        total = media.probe(full)["duration"]
        a = ctx.save_artifact("audio", full, "audio/mpeg", duration=total)
        ctx.step.provider = provider.name
        return {"provider": provider.name, "durations": durations, "total_duration": round(total, 2),
                "artifact_id": a.id, "path": a.path}


class VideoGenerationAgent(Agent):
    key = "video-generation"
    name = "Video Generation Agent"
    description = "Zet scènebeelden om in bewegende clips (FFmpeg, lokaal) met de duur van de voice-over."
    capability = "video"
    paid_possible = False

    def run(self, ctx):
        w, h = ctx.size
        images = ctx.outputs["image-generation"]["images"]
        durations = ctx.outputs["voice-over"]["durations"]
        from ..config import get_settings
        root = get_settings().media_dir
        clips = []
        for i, (img, dur) in enumerate(zip(images, durations), 1):
            out = ctx.project_dir / "clips" / f"clip_{i:02d}.mp4"
            out.parent.mkdir(parents=True, exist_ok=True)
            extra = 0.5 if i == len(images) else 0.0  # laatste clip iets langer; -shortest knipt af op audio
            media.motion_clip(root / img["path"], out, max(dur, 0.5) + extra, w, h, zoom_in=i % 2 == 1)
            clips.append(ctx.rel(out))
            ctx.log("info", f"Clip {i}/{len(images)} gerenderd", None)
        return {"method": "ffmpeg-kenburns", "clips": clips}


class VideoEditingAgent(Agent):
    key = "video-editing"
    name = "Video Editing Agent"
    description = "Monteert clips, voice-over en ingebrande ondertitels tot een YouTube-klare mp4."
    capability = "video"
    paid_possible = False

    def run(self, ctx):
        from ..config import get_settings
        root = get_settings().media_dir
        w, h = ctx.size
        clips = [root / c for c in ctx.outputs["video-generation"]["clips"]]
        silent = media.concat(clips, ctx.project_dir / "silent.mp4")
        audio = root / ctx.outputs["voice-over"]["path"]
        srt = media.build_srt([s["narration"] for s in scenes(ctx)], ctx.outputs["voice-over"]["durations"],
                              ctx.project_dir / "subtitles.srt",
                              max_chars=32 if ctx.project.video_format == "short" else 48)
        ctx.save_artifact("subtitles", srt, "application/x-subrip")
        final = media.final_mix(silent, audio, srt, ctx.project_dir / "final.mp4", ctx.language, w, h)
        silent.unlink(missing_ok=True)
        info = media.probe(final)
        a = ctx.save_artifact("video", final, "video/mp4", **info)
        return {"artifact_id": a.id, "path": a.path, **info}


class ThumbnailAgent(Agent):
    key = "thumbnail"
    name = "Thumbnail Agent"
    description = "Ontwerpt een thumbnail van 1280×720 met krachtige, leesbare tekst."
    capability = "image"

    def estimate(self, ctx):
        provider, model = resolve("image", ctx.selection("thumbnail_image") or ctx.selection("image"))
        return provider.estimate_image(model, 1)

    def run(self, ctx):
        provider, model = resolve("image", ctx.selection("thumbnail_image") or ctx.selection("image"))
        viral = ctx.outputs.get("viral-content") or {}
        words = (viral.get("best_hook") or ctx.project.title).split()
        text = " ".join(words[:5])
        path: Path = ctx.project_dir / "thumbnail.png"
        prompt = (f"YouTube thumbnail background about: {ctx.project.topic}. Bold, high contrast, single clear "
                  "subject, space for large text, no text in image.")
        res = provider.generate_image(prompt, path, 1280, 720, model=model, text_overlay=text, language=ctx.language)
        if res.cost_usd:
            ctx.record_cost(provider.name, res.meta.get("model", model or ""), res.cost_usd, res.units)
        a = ctx.save_artifact("thumbnail", path, "image/png", text=text)
        return {"artifact_id": a.id, "path": a.path, "text": text, "size_bytes": path.stat().st_size}
