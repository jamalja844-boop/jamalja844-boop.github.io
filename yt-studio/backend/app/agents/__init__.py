"""Agent-register en standaardpipeline. Volgorde = afhankelijkheden."""
from __future__ import annotations

from .base import Agent
from .creative import ScriptWriterAgent, SEOAgent, StoryboardAgent
from .media_agents import (
    ImageGenerationAgent,
    ThumbnailAgent,
    VideoEditingAgent,
    VideoGenerationAgent,
    VoiceOverAgent,
)
from .ops import AnalyticsAgent, PublishingAgent, QualityControlAgent
from .research import (
    CompetitorAnalysisAgent,
    MonetizationAgent,
    NicheResearchAgent,
    StrategyAgent,
    ViralContentAgent,
)

PIPELINE: list[Agent] = [
    StrategyAgent(), NicheResearchAgent(), CompetitorAnalysisAgent(), ViralContentAgent(), ScriptWriterAgent(),
    StoryboardAgent(), ImageGenerationAgent(), VoiceOverAgent(), VideoGenerationAgent(), VideoEditingAgent(),
    ThumbnailAgent(), MonetizationAgent(), SEOAgent(), QualityControlAgent(), PublishingAgent(), AnalyticsAgent(),
]
AGENTS: dict[str, Agent] = {a.key: a for a in PIPELINE}

# Agents die altijd moeten draaien (de rest kan per project worden uitgezet)
REQUIRED = {"script-writer", "storyboard", "image-generation", "voice-over", "video-generation", "video-editing",
            "youtube-seo", "quality-control", "publishing"}


def pipeline_for(enabled: list[str] | None) -> list[Agent]:
    if not enabled:
        return PIPELINE
    keep = set(enabled) | REQUIRED
    return [a for a in PIPELINE if a.key in keep]
