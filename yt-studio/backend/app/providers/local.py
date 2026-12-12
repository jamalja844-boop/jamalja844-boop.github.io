"""Gratis lokale providers zonder API-sleutel:
- espeak-ng voor spraak (nl/en/ar) — functioneel, robotachtig; geschikt voor concepten en tests.
- Pillow voor ontwerp-kaarten (scènebeelden en thumbnails met tekst).
"""
from __future__ import annotations

import colorsys
import hashlib
import shutil
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

from .. import media
from .base import ImageProvider, MediaResult, ModelInfo, ProviderError, TTSProvider

FONT_CANDIDATES = {
    "ar": ["/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "default": ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
}


def load_font(language: str, size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES["ar" if language == "ar" else "default"]:
        if Path(path).exists():
            return ImageFont.truetype(path, size, layout_engine=ImageFont.Layout.RAQM
                                      if language == "ar" else ImageFont.Layout.BASIC)
    return ImageFont.load_default(size)


def palette(seed: str) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    h = int(hashlib.sha256(seed.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    c1 = colorsys.hsv_to_rgb(h, 0.65, 0.35)
    c2 = colorsys.hsv_to_rgb((h + 0.12) % 1, 0.75, 0.75)
    return tuple(int(x * 255) for x in c1), tuple(int(x * 255) for x in c2)


def draw_text_block(img: Image.Image, text: str, language: str, box_ratio: float = 0.82, max_size: int | None = None,
                    y_ratio: float = 0.5, highlight: bool = False) -> None:
    w, h = img.size
    draw = ImageDraw.Draw(img)
    size = max_size or int(min(w, h) * 0.085)
    max_w = int(w * box_ratio)
    while size > 14:
        font = load_font(language, size)
        chars = max(8, int(max_w / (size * 0.55)))
        lines = textwrap.wrap(text, width=chars) or [""]
        kw = {"language": language, "direction": "rtl"} if language == "ar" else {}
        widths = [draw.textlength(line, font=font, **kw) for line in lines]
        line_h = int(size * 1.25)
        if max(widths) <= max_w and line_h * len(lines) <= h * 0.55:
            break
        size -= 4
    total_h = line_h * len(lines)
    y = int(h * y_ratio - total_h / 2)
    for line, lw in zip(lines, widths):
        x = int((w - lw) / 2)
        if highlight:
            draw.rounded_rectangle([x - 18, y - 6, x + lw + 18, y + line_h - 4], radius=12, fill=(0, 0, 0, 170))
        draw.text((x + 3, y + 3), line, font=font, fill=(0, 0, 0), **kw)
        draw.text((x, y), line, font=font, fill=(255, 255, 255), **kw)
        y += line_h


def design_card(text: str, out_path: Path, width: int, height: int, language: str, seed: str) -> Path:
    c1, c2 = palette(seed)
    base = Image.new("RGB", (width, height), c1)
    grad = Image.linear_gradient("L").resize((width, height)).rotate(35, expand=False)
    top = Image.new("RGB", (width, height), c2)
    img = Image.composite(top, base, grad)
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    r = int(min(width, height) * 0.45)
    d.ellipse([width - r, -r // 2, width + r // 2, r], fill=(255, 255, 255, 28))
    d.ellipse([-r // 2, height - r, r, height + r // 2], fill=(0, 0, 0, 50))
    img = Image.alpha_composite(img.convert("RGBA"), overlay.filter(ImageFilter.GaussianBlur(8)))
    big = int(min(width, height) * (0.15 if len(text) <= 32 else 0.09))
    draw_text_block(img, text, language, max_size=big)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "PNG", optimize=True)
    return out_path


def fit_image(src: Path, out_path: Path, width: int, height: int, text_overlay: str | None, language: str) -> Path:
    img = ImageOps.fit(Image.open(src).convert("RGB"), (width, height), Image.Resampling.LANCZOS)
    if text_overlay:
        img = img.convert("RGBA")
        shade = Image.new("RGBA", img.size, (0, 0, 0, 90))
        img = Image.alpha_composite(img, shade)
        draw_text_block(img, text_overlay, language, y_ratio=0.72, highlight=True)
    img.convert("RGB").save(out_path, "PNG", optimize=True)
    return out_path


class LocalDesignProvider(ImageProvider):
    name = "local_design"
    label = "Lokale ontwerpkaarten (Pillow)"
    kinds = ("image",)
    paid = False

    def is_configured(self) -> bool:
        return True

    def models(self) -> list[ModelInfo]:
        return [ModelInfo("card-v1", "Tekstkaart met verloop", "image", default=True)]

    def generate_image(self, prompt, out_path, width, height, model=None, text_overlay=None, language="nl"):
        design_card(text_overlay or prompt[:140], out_path, width, height, language, seed=prompt)
        return MediaResult(out_path, cost_usd=0.0, units={"images": 1}, meta={"model": "card-v1"})


class EspeakProvider(TTSProvider):
    name = "espeak"
    label = "eSpeak NG (lokaal, gratis)"
    kinds = ("tts",)
    paid = False
    VOICES = {"nl": "nl", "en": "en-us", "ar": "ar"}

    def is_configured(self) -> bool:
        return shutil.which("espeak-ng") is not None

    def models(self) -> list[ModelInfo]:
        return [ModelInfo("espeak-ng", "eSpeak NG", "tts", default=True)]

    def synthesize(self, text, language, out_path: Path, model=None, voice=None):
        if not self.is_configured():
            raise ProviderError("espeak-ng is niet geïnstalleerd", retryable=False)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        wav = out_path.with_suffix(".wav")
        txt = out_path.with_suffix(".txt")
        txt.write_text(text, encoding="utf-8")
        media.run(["espeak-ng", "-v", voice or self.VOICES.get(language, "en-us"), "-s", "155", "-f", str(txt),
                   "-w", str(wav)], timeout=300)
        media.to_mp3(wav, out_path)
        wav.unlink(missing_ok=True)
        txt.unlink(missing_ok=True)
        return MediaResult(out_path, cost_usd=0.0, units={"characters": len(text)})
