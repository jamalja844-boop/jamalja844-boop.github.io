"""Taalmodel-koppelingen: OpenAI API, Claude API (Anthropic) en lokale modellen via Ollama.

Zonder geconfigureerde sleutel/model werken alle agenten met regelgebaseerde logica.
Iedere aanroep wordt per agent als kostenpost geregistreerd.
"""
from contextvars import ContextVar

import httpx
from sqlalchemy.orm import Session

from .core import get_setting, log
from .models import Agent, CostEntry, Integration
from .security import get_secret


class LLMUnavailable(Exception):
    pass


# Aan zolang het AI-team zelfstandig werkt: dan nooit een betaalde API, ook niet als er een sleutel is ingesteld.
ALLEEN_GRATIS: ContextVar[bool] = ContextVar("alleen_gratis", default=False)


def resolve_provider(db: Session, agent_key: str) -> tuple[str, str]:
    cfg = get_setting(db, "llm")
    agent = db.query(Agent).filter_by(key=agent_key).first()
    provider = (agent.llm_provider if agent and agent.llm_provider not in (None, "auto") else cfg["standaard_provider"])
    if provider == "openai":
        model = (agent and agent.llm_model) or cfg["openai_model"]
    elif provider == "claude":
        model = (agent and agent.llm_model) or cfg["claude_model"]
    elif provider == "ollama":
        model = (agent and agent.llm_model) or cfg["ollama_model"]
    else:
        return "none", ""
    return provider, model


def available(db: Session, agent_key: str) -> bool:
    provider, _ = resolve_provider(db, agent_key)
    if ALLEEN_GRATIS.get() and provider != "ollama":
        return False
    if provider == "openai":
        return bool(get_secret(db, "openai_api_key"))
    if provider == "claude":
        return bool(get_secret(db, "anthropic_api_key"))
    if provider == "ollama":
        return True
    return False


def _cost(db: Session, provider: str, tin: int, tout: int) -> float:
    prices = get_setting(db, "llm")["prijzen"].get(provider, {"in": 0, "out": 0})
    return round(tin / 1e6 * prices["in"] + tout / 1e6 * prices["out"], 5)


def complete(db: Session, agent_key: str, system: str, messages: list[dict], max_tokens: int = 1200,
             purpose: str = "chat", timeout: float = 60) -> str:
    """messages: [{"role": "user"|"assistant", "content": str}]"""
    provider, model = resolve_provider(db, agent_key)
    if ALLEEN_GRATIS.get() and provider != "ollama":
        raise LLMUnavailable("Het AI-team gebruikt geen betaalde API")
    cfg = get_setting(db, "llm")
    tin = tout = 0
    try:
        if provider == "openai":
            key = get_secret(db, "openai_api_key")
            if not key:
                raise LLMUnavailable("Geen OpenAI API-sleutel ingesteld")
            r = httpx.post("https://api.openai.com/v1/chat/completions", timeout=timeout,
                           headers={"Authorization": f"Bearer {key}"},
                           json={"model": model, "max_completion_tokens": max_tokens,
                                 "messages": [{"role": "system", "content": system}, *messages]})
            r.raise_for_status()
            d = r.json()
            text = d["choices"][0]["message"]["content"] or ""
            tin, tout = d.get("usage", {}).get("prompt_tokens", 0), d.get("usage", {}).get("completion_tokens", 0)
        elif provider == "claude":
            key = get_secret(db, "anthropic_api_key")
            if not key:
                raise LLMUnavailable("Geen Claude API-sleutel ingesteld")
            r = httpx.post("https://api.anthropic.com/v1/messages", timeout=timeout,
                           headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                           json={"model": model, "max_tokens": max_tokens, "system": system, "messages": messages})
            r.raise_for_status()
            d = r.json()
            text = "".join(b.get("text", "") for b in d.get("content", []) if b.get("type") == "text")
            tin, tout = d.get("usage", {}).get("input_tokens", 0), d.get("usage", {}).get("output_tokens", 0)
        elif provider == "ollama":
            integ = db.get(Integration, "ollama")
            url = ((integ.config or {}).get("ollama_url") if integ else None) or cfg["ollama_url"]
            r = httpx.post(f"{url.rstrip('/')}/api/chat", timeout=timeout * 2,
                           json={"model": model, "stream": False,
                                 "messages": [{"role": "system", "content": system}, *messages]})
            r.raise_for_status()
            d = r.json()
            text = d.get("message", {}).get("content", "")
            tin, tout = d.get("prompt_eval_count", 0), d.get("eval_count", 0)
        else:
            raise LLMUnavailable("Geen taalmodel ingesteld")
    except LLMUnavailable:
        raise
    except Exception as e:  # netwerk/HTTP-fouten
        log(db, agent_key, "llm_fout", details={"provider": provider, "fout": str(e)[:300]}, level="fout")
        raise LLMUnavailable(f"{provider}: {e}") from e
    db.add(CostEntry(agent_key=agent_key, provider=provider, model=model, tokens_in=tin, tokens_out=tout,
                     cost_eur=_cost(db, provider, tin, tout), purpose=purpose[:200]))
    db.commit()
    return text.strip()


def try_complete(db: Session, agent_key: str, system: str, prompt: str, **kw) -> str | None:
    if not available(db, agent_key):
        return None
    try:
        return complete(db, agent_key, system, [{"role": "user", "content": prompt}], **kw)
    except LLMUnavailable:
        return None
