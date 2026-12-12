"""Strategie- en onderzoeksagents."""
from __future__ import annotations

from ..providers import youtube
from ..providers.base import ProviderError
from .base import Agent, AgentContext

NO_LLM = "Geen LLM-provider geconfigureerd (stel een API-sleutel in of OLLAMA_BASE_URL)"


class LLMAgent(Agent):
    capability = "llm"

    def skip_reason(self, ctx: AgentContext) -> str | None:
        return None if ctx.has_llm() else NO_LLM


class StrategyAgent(LLMAgent):
    key = "youtube-strategy"
    name = "YouTube Strategy Agent"
    description = "Bepaalt positionering, doel en succescriteria van de video binnen de kanaalstrategie."

    def run(self, ctx):
        return ctx.llm_json(
            "Bepaal de strategie voor deze video binnen het kanaal: doel, doelgroep-inzicht, positionering, "
            "contentpijler, gewenste kijkersactie en meetbare KPI's.",
            '{"goal": str, "audience_insight": str, "positioning": str, "content_pillar": str, '
            '"call_to_action": str, "kpis": [{"metric": str, "target": str}], "risks": [str]}')


class NicheResearchAgent(LLMAgent):
    key = "niche-research"
    name = "Niche Research Agent"
    description = "Onderzoekt zoekvraag en subonderwerpen; gebruikt YouTube Data API wanneer beschikbaar."

    def run(self, ctx):
        data = []
        if youtube.data_api_available():
            try:
                data = youtube.search_videos(ctx.project.topic, ctx.language, max_results=15, order="relevance")
                ctx.log("info", f"YouTube Data API: {len(data)} video's gevonden", None)
            except ProviderError as exc:
                ctx.log("warning", f"YouTube Data API niet bruikbaar: {exc}", None)
        out = ctx.llm_json(
            "Analyseer de niche rond dit onderwerp. Gebruik de echte YouTube-data indien aanwezig "
            "(views/titels) en geef concrete subonderwerpen, zoekintenties en kansen.",
            '{"search_intents": [str], "subtopics": [str], "keywords": [str], "opportunities": [str], '
            '"saturation": "low|medium|high", "data_source": "youtube_api|model_knowledge"}',
            {"youtube_results": [{k: v[k] for k in ("title", "channel", "views", "published_at")} for v in data]})
        out["youtube_sample_size"] = len(data)
        return out


class CompetitorAnalysisAgent(Agent):
    key = "competitor-analysis"
    name = "Competitor Analysis Agent"
    description = "Analyseert best presterende video's van concurrenten via de YouTube Data API."
    capability = "youtube"

    def skip_reason(self, ctx):
        if not youtube.data_api_available():
            return "YOUTUBE_API_KEY ontbreekt — concurrentieanalyse vereist echte YouTube-data"
        return None

    def estimate(self, ctx):
        return ctx.estimate_llm()

    def run(self, ctx):
        videos = youtube.search_videos(ctx.project.topic, ctx.language, max_results=15, order="viewCount")
        top = sorted(videos, key=lambda v: v["views"], reverse=True)[:10]
        out = {"top_videos": top, "median_views": sorted(v["views"] for v in top)[len(top) // 2] if top else 0}
        if ctx.has_llm() and top:
            out["analysis"] = ctx.llm_json(
                "Analyseer deze echte topvideo's: welke titelpatronen, hooks, lengtes en invalshoeken werken? "
                "Wat ontbreekt (content gap) waarmee wij ons kunnen onderscheiden?",
                '{"title_patterns": [str], "angles": [str], "content_gaps": [str], "differentiation": str}',
                {"top_videos": top})
        return out


class ViralContentAgent(LLMAgent):
    key = "viral-content"
    name = "Viral Content Agent"
    description = "Ontwikkelt hooks, invalshoeken en retentie-elementen."

    def run(self, ctx):
        ctx_data = {k: ctx.outputs.get(k) for k in ("youtube-strategy", "niche-research", "competitor-analysis")
                    if ctx.outputs.get(k)}
        return ctx.llm_json(
            "Bedenk 5 sterke hooks (eerste 3 seconden), kies de beste invalshoek en geef retentietechnieken "
            "(pattern interrupts, open loops). Geen clickbait die de inhoud niet waarmaakt.",
            '{"hooks": [str], "best_hook": str, "angle": str, "retention_devices": [str], '
            '"emotional_trigger": str, "viral_score_estimate": int}', ctx_data)


class MonetizationAgent(LLMAgent):
    key = "monetization"
    name = "Monetization Agent"
    description = "Adviseert over inkomstenbronnen en controleert YPP-geschiktheid van de inhoud."

    def run(self, ctx):
        stats = None
        if ctx.channel.youtube_channel_id and youtube.data_api_available():
            try:
                stats = youtube.channel_stats(ctx.channel.youtube_channel_id)
            except ProviderError as exc:
                ctx.log("warning", f"Kanaalstatistieken niet opgehaald: {exc}", None)
        out = ctx.llm_json(
            "Geef monetisatie-advies voor deze video: advertentievriendelijkheid (YouTube-richtlijnen), "
            "geschikte affiliate-categorieën, sponsormogelijkheden, eigen producten en een CTA voor de beschrijving. "
            "Beoordeel YPP-voortgang alleen op basis van de meegegeven echte statistieken.",
            '{"ad_friendly": bool, "ad_friendly_notes": [str], "revenue_streams": [{"type": str, "idea": str}], '
            '"description_cta": str, "ypp_status": str}',
            {"channel_stats": stats, "script": (ctx.outputs.get("script-writer") or {}).get("full_text", "")[:4000]})
        out["channel_stats"] = stats
        return out
