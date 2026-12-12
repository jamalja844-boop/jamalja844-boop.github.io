"""Basis voor alle agents: context, LLM-hulp met JSON-validatie, kostenregistratie en artefacten."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable

from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Artifact, Channel, CostEntry, Project, Run, Step
from ..providers.base import LLMResult, ProviderError
from ..providers.registry import resolve

LANG_NAMES = {"nl": "Nederlands", "en": "English", "ar": "العربية (Modern Standard Arabic)"}


class AwaitingApproval(Exception):
    """Wordt gegooid door een agent die menselijke goedkeuring nodig heeft (bv. publiceren)."""

    def __init__(self, approval_id: int, message: str):
        super().__init__(message)
        self.approval_id = approval_id


class SkipStep(Exception):
    """Agent kan/hoeft niet te draaien (bv. geen provider geconfigureerd). Wordt als 'skipped' gelogd."""


@lru_cache
def load_skill(key: str) -> str:
    path = get_settings().skills_dir / key / "SKILL.md"
    if not path.exists():
        return ""
    text = path.read_text(encoding="utf-8")
    if text.startswith("---"):  # YAML-frontmatter verwijderen
        parts = text.split("---", 2)
        text = parts[2] if len(parts) == 3 else text
    return text.strip()


def extract_json(text: str) -> dict:
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.S)
    if fence:
        text = fence.group(1)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("geen JSON-object gevonden")
    return json.loads(text[start:end + 1])


@dataclass
class AgentContext:
    db: Session
    project: Project
    channel: Channel
    run: Run
    step: Step
    outputs: dict[str, dict]
    log: Callable[[str, str, dict | None], None]
    cost_accum: float = 0.0
    extra: dict = field(default_factory=dict)

    # ---------- afmetingen ----------
    @property
    def size(self) -> tuple[int, int]:
        return (1080, 1920) if self.project.video_format == "short" else (1920, 1080)

    @property
    def language(self) -> str:
        return self.project.language

    @property
    def project_dir(self) -> Path:
        d = get_settings().media_dir / f"project_{self.project.id}" / f"run_{self.run.id}"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def rel(self, path: Path) -> str:
        return str(path.resolve().relative_to(get_settings().media_dir.resolve()))

    def selection(self, kind: str) -> str | None:
        sel = self.project.model_selection or {}
        return sel.get(f"{self.step.agent}:{kind}") or sel.get(kind)

    # ---------- kosten & artefacten ----------
    def record_cost(self, provider: str, model: str, cost: float, units: dict) -> None:
        self.cost_accum += cost
        self.step.cost_usd = round((self.step.cost_usd or 0) + cost, 6)
        self.project.spent_usd = round((self.project.spent_usd or 0) + cost, 6)
        self.db.add(CostEntry(project_id=self.project.id, step_id=self.step.id, provider=provider, model=model,
                              units=units, cost_usd=cost))
        self.db.commit()

    def save_artifact(self, kind: str, path: Path, mime: str, **meta: Any) -> Artifact:
        a = Artifact(project_id=self.project.id, step_id=self.step.id, kind=kind, path=self.rel(path), mime=mime,
                     meta=meta)
        self.db.add(a)
        self.db.commit()
        return a

    # ---------- LLM ----------
    def has_llm(self) -> bool:
        try:
            resolve("llm", self.selection("llm"))
            return True
        except ProviderError:
            return False

    def brief(self) -> dict:
        p, c = self.project, self.channel
        return {"channel": {"name": c.name, "niche": c.niche, "description": c.description,
                            "target_audience": c.target_audience, "language": c.language},
                "video": {"title": p.title, "topic": p.topic, "language": LANG_NAMES.get(p.language, p.language),
                          "format": "YouTube Short (9:16, max 60s)" if p.video_format == "short"
                          else "Long-form YouTube video (16:9)",
                          "target_duration_seconds": p.target_duration_sec}}

    def llm_json(self, task: str, schema_hint: str, context: dict | None = None, max_tokens: int = 6000) -> dict:
        provider, model = resolve("llm", self.selection("llm"))
        system = (load_skill(self.step.agent) or f"You are the {self.step.agent} agent.") + (
            f"\n\nSchrijf alle publieksgerichte tekst in: {LANG_NAMES.get(self.language, self.language)}. "
            "Verzin geen statistieken, bronnen of citaten; markeer aannames expliciet.")
        prompt = (f"## Briefing\n{json.dumps(self.brief(), ensure_ascii=False, indent=2)}\n\n"
                  + (f"## Context van eerdere agents\n{json.dumps(context, ensure_ascii=False, indent=2)[:30000]}\n\n"
                     if context else "")
                  + f"## Taak\n{task}\n\n## Uitvoerformaat (JSON)\n{schema_hint}")
        last_err = None
        for attempt in range(2):
            res: LLMResult = provider.complete(system, prompt, model=model, max_tokens=max_tokens, json_mode=True)
            self.record_cost(provider.name, res.model or (model or ""), res.cost_usd,
                             {"input_tokens": res.input_tokens, "output_tokens": res.output_tokens})
            self.step.provider, self.step.model = provider.name, res.model or model
            try:
                return extract_json(res.text)
            except (ValueError, json.JSONDecodeError) as exc:
                last_err = exc
                self.log("warning", f"Ongeldige JSON van model (poging {attempt + 1}), herstelpoging", None)
                prompt += "\n\nLET OP: je vorige antwoord was geen geldig JSON. Geef ALLEEN het JSON-object."
        raise ProviderError(f"Model gaf geen geldig JSON: {last_err}", retryable=True)

    def estimate_llm(self, in_tokens: int = 3000, out_tokens: int = 2500) -> float:
        try:
            provider, model = resolve("llm", self.selection("llm"))
        except ProviderError:
            return 0.0
        return provider.estimate(model, in_tokens, out_tokens)


class Agent:
    key: str = ""
    name: str = ""
    description: str = ""
    capability: str = "llm"  # llm | image | tts | video | youtube | rules
    paid_possible: bool = True

    def skip_reason(self, ctx: AgentContext) -> str | None:
        return None

    def estimate(self, ctx: AgentContext) -> float:
        return ctx.estimate_llm() if self.capability == "llm" else 0.0

    def run(self, ctx: AgentContext) -> dict:
        raise NotImplementedError

    def info(self) -> dict:
        return {"key": self.key, "name": self.name, "description": self.description, "capability": self.capability,
                "has_skill": bool(load_skill(self.key))}
