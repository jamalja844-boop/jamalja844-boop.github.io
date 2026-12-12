"""Kwaliteitscontrole, publicatie (met verplichte goedkeuring) en analytics."""
from __future__ import annotations

import json
import re
from datetime import date, timedelta

from .. import media
from ..config import get_settings
from ..models import Approval, Channel
from ..providers import youtube
from ..providers.base import ProviderError
from ..security import decrypt, encrypt
from .base import Agent, AwaitingApproval

RISKY_CLAIMS = [r"\bgegarandeerd\b", r"\bguaranteed\b", r"\b100\s?%\s?(zeker|genezing|cure|winst|profit)",
                r"\bget rich quick\b", r"\bsnel rijk\b", r"\bmiracle cure\b", r"\bwondermiddel\b", r"مضمون"]


def channel_token(db, channel: Channel) -> dict:
    if not channel.oauth_token_enc:
        raise ProviderError("YouTube-kanaal is niet gekoppeld (OAuth). Koppel het kanaal in het dashboard.",
                            retryable=False)
    token = json.loads(decrypt(channel.oauth_token_enc))
    token, changed = youtube.ensure_fresh(token)
    if changed:
        channel.oauth_token_enc = encrypt(json.dumps(token))
        db.commit()
    return token


class QualityControlAgent(Agent):
    key = "quality-control"
    name = "Quality Control Agent"
    description = "Technische, inhoudelijke en beleidscontroles. Blokkeert publicatie bij kritieke fouten."
    capability = "rules"
    paid_possible = False

    def run(self, ctx):
        checks: list[dict] = []

        def check(name, ok, detail="", severity="critical"):
            checks.append({"name": name, "passed": bool(ok), "detail": detail, "severity": severity})

        root = get_settings().media_dir
        video = ctx.outputs.get("video-editing") or {}
        w, h = ctx.size
        if video.get("path") and (root / video["path"]).exists():
            info = media.probe(root / video["path"])
            check("video_resolution", (info["width"], info["height"]) == (w, h), f"{info['width']}x{info['height']}")
            check("video_codec_h264", info["video_codec"] == "h264", str(info["video_codec"]))
            check("audio_present", info["has_audio"] and info["audio_codec"] == "aac", str(info["audio_codec"]))
            limit = 180 if ctx.project.video_format == "short" else 12 * 3600
            check("duration_within_limit", 1 <= info["duration"] <= limit, f"{info['duration']:.1f}s (max {limit}s)")
            target = ctx.project.target_duration_sec
            check("duration_near_target", abs(info["duration"] - target) <= max(10, target * 0.35),
                  f"{info['duration']:.1f}s vs doel {target}s", severity="warning")
        else:
            check("video_exists", False, "Geen eindvideo gevonden")

        seo = ctx.outputs.get("youtube-seo") or {}
        title = seo.get("title", "")
        check("title_length", 1 <= len(title) <= 100, f"{len(title)} tekens")
        check("title_no_angle_brackets", "<" not in title and ">" not in title)
        check("description_length", len(seo.get("description", "").encode()) <= 5000,
              f"{len(seo.get('description', '').encode())} bytes")
        tags_len = sum(len(t) for t in seo.get("tags", [])) + max(0, len(seo.get("tags", [])) - 1)
        check("tags_length", tags_len <= 500, f"{tags_len} tekens")
        check("title_not_all_caps", not (title.isupper() and len(title) > 10), severity="warning")

        thumb = ctx.outputs.get("thumbnail") or {}
        if thumb.get("path"):
            check("thumbnail_size", thumb.get("size_bytes", 0) <= 2 * 1024 * 1024,
                  f"{thumb.get('size_bytes', 0) // 1024} KB (max 2048 KB)")

        script = (ctx.outputs.get("script-writer") or {}).get("full_text", "")
        check("script_present", len(script.split()) >= 5, f"{len(script.split())} woorden")
        corpus = " ".join([script, title, seo.get("description", "")])
        hits = [p for p in RISKY_CLAIMS if re.search(p, corpus, re.I)]
        check("no_misleading_claims", not hits, ", ".join(hits) or "", severity="warning")
        check("ai_disclosure", "AI" in seo.get("description", "") or "الذكاء الاصطناعي" in seo.get("description", ""),
              severity="warning")
        check("within_budget", ctx.project.spent_usd <= max(ctx.project.approved_budget_usd, ctx.project.budget_usd)
              + 1e-6, f"${ctx.project.spent_usd:.4f} besteed")

        review = None
        if ctx.has_llm() and script:
            try:
                review = ctx.llm_json(
                    "Beoordeel script en metadata kritisch op feitelijke risico's, misleiding, auteursrecht, "
                    "YouTube-communityrichtlijnen en taalfouten. Wees concreet.",
                    '{"score": int, "issues": [{"severity": "critical|warning", "text": str}], "verdict": str}',
                    {"script": script[:8000], "title": title, "description": seo.get("description", "")})
                for iss in review.get("issues", [])[:10]:
                    check("ai_review", iss.get("severity") != "critical", iss.get("text", ""), severity="warning")
            except ProviderError as exc:
                ctx.log("warning", f"AI-review overgeslagen: {exc}", None)

        critical = [c for c in checks if not c["passed"] and c["severity"] == "critical"]
        result = {"passed": not critical, "checks": checks, "ai_review": review,
                  "summary": f"{sum(c['passed'] for c in checks)}/{len(checks)} controles geslaagd"}
        if critical:
            ctx.step.output = result
            ctx.db.commit()  # rapport bewaren, ook al faalt de stap
            raise ProviderError("Kwaliteitscontrole afgekeurd: " + "; ".join(f"{c['name']} ({c['detail']})"
                                                                           for c in critical), retryable=False)
        return result


class PublishingAgent(Agent):
    key = "publishing"
    name = "Publishing Agent"
    description = "Uploadt naar YouTube — uitsluitend na expliciete goedkeuring; standaard privé."
    capability = "youtube"
    paid_possible = False

    def run(self, ctx):
        db = ctx.db
        approval = (db.query(Approval).filter_by(run_id=ctx.run.id, kind="publish")
                    .order_by(Approval.id.desc()).first())
        seo = ctx.outputs["youtube-seo"]
        if approval is None:
            approval = Approval(project_id=ctx.project.id, run_id=ctx.run.id, kind="publish", payload={
                "title": seo["title"], "description": seo["description"], "tags": seo["tags"],
                "video_artifact_id": ctx.outputs["video-editing"]["artifact_id"],
                "thumbnail_artifact_id": (ctx.outputs.get("thumbnail") or {}).get("artifact_id"),
                "privacy": "private", "channel_connected": bool(ctx.channel.oauth_token_enc),
                "qc_summary": (ctx.outputs.get("quality-control") or {}).get("summary")})
            db.add(approval)
            db.commit()
            raise AwaitingApproval(approval.id, "Wacht op goedkeuring voor publicatie")
        if approval.status == "pending":
            raise AwaitingApproval(approval.id, "Wacht op goedkeuring voor publicatie")
        if approval.status == "rejected":
            return {"published": False, "reason": "Publicatie afgewezen", "note": approval.note}

        privacy = approval.payload.get("privacy", "private")
        if approval.payload.get("export_only"):
            return {"published": False, "reason": "Alleen export gekozen; video staat klaar om te downloaden"}
        token = channel_token(db, ctx.channel)
        root = get_settings().media_dir
        payload = approval.payload
        video_id = youtube.upload_video(token, root / ctx.outputs["video-editing"]["path"], payload["title"],
                                        payload["description"], payload["tags"], ctx.language, privacy=privacy)
        ctx.project.youtube_video_id = video_id
        thumb = ctx.outputs.get("thumbnail") or {}
        if thumb.get("path") and ctx.project.video_format == "long":
            try:
                youtube.set_thumbnail(token, video_id, root / thumb["path"])
            except ProviderError as exc:  # vereist geverifieerd kanaal
                ctx.log("warning", f"Thumbnail niet ingesteld: {exc}", None)
        db.commit()
        return {"published": True, "video_id": video_id, "privacy": privacy,
                "url": f"https://www.youtube.com/watch?v={video_id}"}


class AnalyticsAgent(Agent):
    key = "analytics"
    name = "Analytics Agent"
    description = "Haalt prestaties op via de YouTube Analytics API en geeft verbeteradvies."
    capability = "youtube"
    paid_possible = False

    def skip_reason(self, ctx):
        if not ctx.project.youtube_video_id:
            return "Video nog niet gepubliceerd — analytics later via het dashboard verversen"
        if not ctx.channel.oauth_token_enc:
            return "Kanaal niet gekoppeld via OAuth"
        return None

    def run(self, ctx):
        return collect_analytics(ctx.db, ctx.channel, ctx.project.youtube_video_id, days=28)


def collect_analytics(db, channel: Channel, video_id: str | None, days: int = 28) -> dict:
    token = channel_token(db, channel)
    end = date.today()
    report = youtube.analytics_report(token, end - timedelta(days=days), end, video_id)
    return {"period_days": days, "video_id": video_id, **report}
