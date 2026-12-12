"""Test-provider die het LLM-contract nabootst (alleen voor tests, wordt nooit in productie geregistreerd)."""
import json

from app.providers.base import LLMProvider, LLMResult, ModelInfo, ProviderError

SCRIPT = ("Je badkamer kan in tien minuten stralen. Begin bovenaan en werk naar beneden. "
          "Gebruik azijn tegen kalk op de kraan. Spoel alles na met warm water. Volg ons voor meer tips!")


class FakeLLM(LLMProvider):
    name = "fake"
    label = "Fake LLM"
    kinds = ("llm",)
    paid = True

    def __init__(self, fail_times=0, retryable=True, bad_json_once=False):
        self.calls, self.fail_times, self.retryable, self.bad_json_once = 0, fail_times, retryable, bad_json_once

    def is_configured(self):
        return True

    def models(self):
        return [ModelInfo("fake-1", "Fake 1", "llm", 1.0, 5.0, default=True)]

    def complete(self, system, prompt, model=None, max_tokens=4000, json_mode=False):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise ProviderError("tijdelijke fout", retryable=self.retryable, status_code=503)
        if self.bad_json_once and self.calls == 1:
            return LLMResult("geen json", 100, 10, self.estimate(model, 100, 10), "fake-1")
        sentences = [s.strip() + "." for s in SCRIPT.split(".") if s.strip()]
        data = {
            "goal": "abonnees", "audience_insight": "druk", "positioning": "snel", "content_pillar": "tips",
            "call_to_action": "Volg ons", "kpis": [{"metric": "CTR", "target": "5%"}], "risks": [],
            "search_intents": ["how-to"], "subtopics": ["kalk"], "keywords": ["badkamer"], "opportunities": [],
            "saturation": "medium", "data_source": "model_knowledge",
            "hooks": ["Stralende badkamer in 10 minuten?"], "best_hook": "Stralende badkamer in 10 minuten",
            "angle": "snelheid", "retention_devices": [], "emotional_trigger": "opluchting", "viral_score_estimate": 6,
            "hook": sentences[0], "sections": sentences, "full_text": SCRIPT, "sources_needed": [],
            "scenes": [{"narration": s, "visual_prompt": "clean bathroom", "on_screen_text": s[:20]} for s in sentences],
            "style": "bright",
            "title": "Badkamer schoon in 10 minuten <test>", "title_alternatives": [],
            "description": "Snelle schoonmaaktips voor je badkamer.", "tags": ["badkamer", "schoonmaken", "tips"],
            "hashtags": ["schoonmaken", "#tips"],
            "ad_friendly": True, "ad_friendly_notes": [], "revenue_streams": [], "description_cta": "Bel ons",
            "ypp_status": "onbekend", "score": 8, "issues": [], "verdict": "ok",
        }
        return LLMResult(json.dumps(data), 1000, 500, self.estimate(model, 1000, 500), "fake-1")
