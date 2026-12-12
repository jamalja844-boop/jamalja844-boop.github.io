"""Script, storyboard en SEO."""
from __future__ import annotations

import re

from .base import Agent
from .research import NO_LLM

WORDS_PER_SECOND = {"nl": 2.3, "en": 2.5, "ar": 2.0}


def split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?؟。])\s+|\n+", text.strip())
    return [p.strip() for p in parts if p.strip()]


class ScriptWriterAgent(Agent):
    key = "script-writer"
    name = "Script Writer Agent"
    description = "Schrijft het volledige voice-over script (of gebruikt het handmatige script)."

    def skip_reason(self, ctx):
        if not ctx.project.manual_script and not ctx.has_llm():
            return None  # run() geeft een duidelijke fout: zonder script kan de pipeline niet verder
        return None

    def estimate(self, ctx):
        return 0.0 if ctx.project.manual_script else ctx.estimate_llm(4000, 3000)

    def run(self, ctx):
        if ctx.project.manual_script:
            text = ctx.project.manual_script.strip()
            return {"method": "manual", "full_text": text, "sections": split_sentences(text),
                    "word_count": len(text.split()), "hook": split_sentences(text)[0] if text else ""}
        if not ctx.has_llm():
            from ..providers.base import ProviderError
            raise ProviderError(f"Script nodig: vul een handmatig script in of configureer een LLM. ({NO_LLM})")
        words = int(ctx.project.target_duration_sec * WORDS_PER_SECOND.get(ctx.language, 2.3))
        data = ctx.llm_json(
            f"Schrijf het gesproken script (alleen wat de voice-over zegt, geen regieaanwijzingen) van ongeveer "
            f"{words} woorden. Begin met de beste hook, houd zinnen kort en spreekbaar, eindig met een CTA.",
            '{"hook": str, "sections": [str], "call_to_action": str, "full_text": str, "sources_needed": [str]}',
            {k: ctx.outputs.get(k) for k in ("youtube-strategy", "niche-research", "viral-content",
                                              "competitor-analysis") if ctx.outputs.get(k)})
        data["full_text"] = data.get("full_text") or " ".join(data.get("sections", []))
        data["word_count"] = len(data["full_text"].split())
        data["method"] = "llm"
        return data


class StoryboardAgent(Agent):
    key = "storyboard"
    name = "Storyboard Agent"
    description = "Verdeelt het script in scènes met beeldprompt, schermtekst en duur."

    def estimate(self, ctx):
        return ctx.estimate_llm(3000, 3000) if ctx.has_llm() else 0.0

    def run(self, ctx):
        script = ctx.outputs["script-writer"]["full_text"]
        max_scenes = 8 if ctx.project.video_format == "short" else 20
        if ctx.has_llm():
            data = ctx.llm_json(
                f"Maak een storyboard van maximaal {max_scenes} scènes. Verdeel het VOLLEDIGE script letterlijk over "
                "de scènes (narration samen = exact het script). Geef per scène een Engelse beeldprompt voor een "
                "beeldgenerator (geen tekst in het beeld, geen echte personen of merken) en een korte schermtekst "
                "(max 6 woorden) in de videotaal.",
                '{"scenes": [{"narration": str, "visual_prompt": str, "on_screen_text": str}], "style": str}',
                {"script": script})
            scenes = [s for s in data.get("scenes", []) if s.get("narration")]
            if scenes:
                return {"method": "llm", "style": data.get("style", ""), "scenes": scenes[:max_scenes]}
            ctx.log("warning", "Storyboard van model leeg; regelgebaseerde verdeling gebruikt", None)
        sentences = split_sentences(script)
        per = max(1, -(-len(sentences) // max_scenes))
        scenes = []
        for i in range(0, len(sentences), per):
            narration = " ".join(sentences[i:i + per])
            words = narration.split()
            scenes.append({"narration": narration, "visual_prompt": f"{ctx.project.topic}: {narration}"[:400],
                           "on_screen_text": " ".join(words[:6]) + ("…" if len(words) > 6 else "")})
        return {"method": "rules", "style": "clean gradient cards", "scenes": scenes}


TITLE_MAX, DESC_MAX, TAGS_MAX = 100, 5000, 500


def sanitize_title(t: str) -> str:
    return re.sub(r"[<>]", "", t).strip()[:TITLE_MAX]


def fit_tags(tags: list[str]) -> list[str]:
    out, total = [], 0
    for t in tags:
        t = re.sub(r"[<>,]", "", str(t)).strip().strip(".:;!?#\"'()[]{}").strip()
        if not t or t.lower() in (o.lower() for o in out):
            continue
        cost = len(t) + (2 if " " in t else 0) + (1 if out else 0)
        if total + cost > TAGS_MAX:
            break
        out.append(t)
        total += cost
    return out


class SEOAgent(Agent):
    key = "youtube-seo"
    name = "YouTube SEO Agent"
    description = "Titel, beschrijving, tags, hashtags en hoofdstukken binnen de YouTube-limieten."

    def estimate(self, ctx):
        return ctx.estimate_llm(3000, 1500) if ctx.has_llm() else 0.0

    def run(self, ctx):
        script = ctx.outputs["script-writer"]["full_text"]
        if ctx.has_llm():
            data = ctx.llm_json(
                "Schrijf YouTube-metadata: titel (max 70 tekens aanbevolen, hard max 100, geen < of >), beschrijving "
                "(eerste 150 tekens bevatten het hoofdzoekwoord), 10-20 tags, 3 hashtags. Eerlijk t.o.v. de inhoud.",
                '{"title": str, "title_alternatives": [str], "description": str, "tags": [str], "hashtags": [str]}',
                {"script": script[:6000], "niche": ctx.outputs.get("niche-research"),
                 "monetization_cta": (ctx.outputs.get("monetization") or {}).get("description_cta")})
            method = "llm"
        else:
            words = [w.strip(".,!?").lower() for w in (ctx.project.topic + " " + ctx.project.title).split()]
            kws = [w for w in dict.fromkeys(words) if len(w) > 3][:12]
            first = " ".join(script.split()[:60])
            data = {"title": ctx.project.title, "title_alternatives": [], "tags": kws,
                    "hashtags": ["#" + w.replace(" ", "") for w in kws[:3]], "description": first}
            method = "rules"
        hashtags = [h if h.startswith("#") else f"#{h}" for h in data.get("hashtags", [])][:3]
        desc = (data.get("description", "") + ("\n\n" + " ".join(hashtags) if hashtags else "")).strip()
        disclosure = {"nl": "Deze video is gemaakt met behulp van AI.", "en": "This video was made with the help of AI.",
                      "ar": "تم إنشاء هذا الفيديو بمساعدة الذكاء الاصطناعي."}[ctx.language]
        if disclosure not in desc:
            desc += f"\n\n{disclosure}"
        return {"method": method, "title": sanitize_title(data.get("title") or ctx.project.title),
                "title_alternatives": [sanitize_title(t) for t in data.get("title_alternatives", [])][:5],
                "description": desc[:DESC_MAX].replace("<", "").replace(">", ""),
                "tags": fit_tags(data.get("tags", [])), "hashtags": hashtags}
