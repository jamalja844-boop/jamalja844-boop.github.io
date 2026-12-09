"""Script + storyboard generation."""

from __future__ import annotations

import json
import math
import re

from app.providers.base import BaseProvider, Capability, GenRequest, ProviderError

LANG_NAMES = {"nl": "Nederlands", "en": "English", "de": "Deutsch", "fr": "Français", "es": "Español",
              "ar": "العربية", "tr": "Türkçe", "it": "Italiano", "pt": "Português", "pl": "Polski"}

SYSTEM = (
    "You are a professional video director and scriptwriter. You write narration that is natural to read aloud "
    "and you design visual prompts for text-to-image and text-to-video models. Answer with JSON only."
)

SCENE_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "narration": {"type": "string"},
                    "visual_prompt": {"type": "string"},
                    "camera": {"type": "string"},
                    "duration_seconds": {"type": "number"},
                },
                "required": ["narration", "visual_prompt", "duration_seconds"],
            },
        },
    },
    "required": ["scenes"],
}


def target_scene_count(duration_seconds: int, scene_seconds: float = 7.0) -> int:
    return max(1, min(150, math.ceil(duration_seconds / scene_seconds)))


def extract_json(text: str) -> dict:
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if fence:
        text = fence.group(1)
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end < 0:
        raise ProviderError("Model gaf geen JSON terug", retryable=True)
    try:
        return json.loads(text[start:end + 1])
    except json.JSONDecodeError as e:
        raise ProviderError(f"Ongeldige JSON van model: {e}", retryable=True) from e


def _prompt(project, n_scenes: int, seconds: float, section: str | None = None, previous: str | None = None) -> str:
    lang = LANG_NAMES.get(project.language, project.language)
    char = project.character or {}
    parts = [
        f"Create a video storyboard about: {project.topic}",
        f"Narration language: {lang}. Visual prompts must be in English.",
        f"Visual style: {project.style}. Aspect ratio {project.aspect_ratio}.",
        f"Exactly {n_scenes} scenes, total about {int(seconds)} seconds; each scene 4-10 seconds.",
        "Narration speed is about 2.5 words per second: keep each scene's narration short enough for its duration.",
        "visual_prompt: one concrete, detailed shot description (subject, action, setting, lighting, lens). "
        "No text or logos in the image.",
    ]
    if char.get("description"):
        parts.append(f"Recurring main character '{char.get('name', 'the character')}': {char['description']}. "
                     "Refer to them by name in narration where natural, and describe them identically in every "
                     "visual_prompt where they appear.")
    if project.script:
        parts.append(f"Base the narration on this script (keep its content and order):\n{project.script}")
    if section:
        parts.append(f"This part covers only the section: {section}")
    if previous:
        parts.append(f"The previous part ended with: {previous}")
    parts.append('Return JSON: {"title": str, "scenes": [{"title", "narration", "visual_prompt", "camera", '
                 '"duration_seconds"}]}')
    return "\n".join(parts)


async def _call(llm: BaseProvider, prompt: str, out_dir, seed: int) -> dict:
    last_err: Exception | None = None
    for attempt in range(3):  # LLMs occasionally emit broken JSON; retry with a different seed
        try:
            res = await llm.generate(GenRequest(capability=Capability.text, out_dir=out_dir, prompt=prompt,
                                                system=SYSTEM, json_output=True, seed=seed + attempt,
                                                extra={"json_schema": SCENE_SCHEMA}))
            data = extract_json(res.text or "")
            if not data.get("scenes"):
                raise ProviderError("JSON bevat geen scenes")
            return data
        except ProviderError as e:
            last_err = e
            if not e.retryable:
                raise
    raise ProviderError(f"Storyboard mislukt na 3 pogingen: {last_err}")


async def plan_storyboard(project, llm: BaseProvider, out_dir) -> dict:
    """Returns {"title", "scenes": [...]}; long videos are planned in sections to stay within LLM limits."""
    n = target_scene_count(project.duration_seconds)
    if n <= 20:
        data = await _call(llm, _prompt(project, n, project.duration_seconds), out_dir, seed=project_seed(project))
        return normalize(data, project.duration_seconds)
    # Long-form: outline first, then scenes per section.
    sections_n = math.ceil(n / 15)
    outline_prompt = (
        f"Create an outline for a {project.duration_seconds // 60}-minute video about: {project.topic}. "
        f"Style: {project.style}. Return JSON {{\"title\": str, \"sections\": [str]}} with exactly "
        f"{sections_n} section summaries in English."
    )
    res = await llm.generate(GenRequest(capability=Capability.text, out_dir=out_dir, prompt=outline_prompt,
                                        system=SYSTEM, json_output=True, seed=project_seed(project)))
    outline = extract_json(res.text or "")
    sections = outline.get("sections") or []
    if not sections:
        raise ProviderError("Outline zonder secties")
    per = math.ceil(n / len(sections))
    sec_seconds = project.duration_seconds / len(sections)
    scenes: list[dict] = []
    for i, sec in enumerate(sections):
        prev = scenes[-1]["narration"] if scenes else None
        data = await _call(llm, _prompt(project, per, sec_seconds, section=sec, previous=prev), out_dir,
                           seed=project_seed(project) + i * 7)
        scenes += data["scenes"]
    return normalize({"title": outline.get("title", project.title), "scenes": scenes}, project.duration_seconds)


def normalize(data: dict, total_seconds: float) -> dict:
    scenes = []
    for s in data.get("scenes", []):
        scenes.append({
            "title": str(s.get("title", ""))[:300],
            "narration": str(s.get("narration", "")).strip(),
            "visual_prompt": str(s.get("visual_prompt", "")).strip(),
            "camera": str(s.get("camera", ""))[:200],
            "duration_seconds": float(min(max(float(s.get("duration_seconds") or 6), 2), 20)),
        })
    total = sum(s["duration_seconds"] for s in scenes) or 1
    factor = total_seconds / total
    if 0.5 < factor < 2:  # scale to requested length without breaking per-scene bounds too much
        for s in scenes:
            s["duration_seconds"] = round(min(max(s["duration_seconds"] * factor, 2), 20), 2)
    return {"title": data.get("title", ""), "scenes": scenes}


def headline(text: str, max_words: int = 6) -> str:
    """A short on-screen title for a scene: the part before a colon ("Tip 2: ..."), the first sentence if it
    is short, otherwise its first few words."""
    text = " ".join(text.split())
    head, sep, _ = text.partition(":")
    if sep and 0 < len(head.split()) <= max_words:
        return head.strip()
    first = re.split(r"(?<=[.!?])\s+", text, maxsplit=1)[0]
    words = first.split()
    if len(words) <= max_words + 2:
        return first
    return " ".join(words[:max_words]).rstrip(",;") + "…"


def storyboard_from_script(project) -> dict:
    """No LLM configured: split the user's own script into scenes (one paragraph/sentence group per scene)."""
    text = project.script.strip()
    if not text:
        raise ProviderError("Geen tekstmodel ingesteld en geen eigen script opgegeven", retryable=False)
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    if len(paragraphs) == 1:
        sentences = re.split(r"(?<=[.!?])\s+", paragraphs[0])
        n = target_scene_count(project.duration_seconds)
        size = max(1, math.ceil(len(sentences) / n))
        paragraphs = [" ".join(sentences[i:i + size]) for i in range(0, len(sentences), size)]
    per = project.duration_seconds / len(paragraphs)
    scenes = [{"title": headline(p) or f"Scène {i + 1}", "narration": p, "visual_prompt": f"{project.style}, {p}", "camera": "",
               "duration_seconds": round(max(2.0, per), 2)} for i, p in enumerate(paragraphs)]
    return {"title": project.title, "scenes": scenes}


def project_seed(project) -> int:
    char = project.character or {}
    if char.get("seed"):
        return int(char["seed"])
    return int(project.id[:8], 16) % 2**31


def visual_prompt(project, scene) -> str:
    char = project.character or {}
    parts = []
    name = char.get("name")
    if char.get("description") and (not name or name.lower() in (scene.visual_prompt + scene.narration).lower()):
        parts.append(char["description"])
    parts.append(scene.visual_prompt)
    if scene.camera:
        parts.append(scene.camera)
    parts.append(f"{project.style} style, high detail, coherent lighting")
    return ", ".join(p for p in parts if p)
