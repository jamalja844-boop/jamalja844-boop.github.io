"""Genereert app-iconen en splash-schermen (Android + iOS) uit het officiële logo.
Gebruik: python scripts/make_assets.py  (vereist Pillow; zit in backend/requirements.txt)"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT.parent / "frontend" / "public" / "clean-schoonmaakbedrijf-logo-wit.png"
BRAND = (19, 81, 124, 255)
logo = Image.open(LOGO).convert("RGBA")


def canvas(w: int, h: int, logo_frac: float, transparent: bool = False) -> Image.Image:
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0) if transparent else BRAND)
    lw = int(min(w, h) * logo_frac)
    lh = int(lw * logo.height / logo.width)
    im.alpha_composite(logo.resize((lw, lh), Image.LANCZOS), ((w - lw) // 2, (h - lh) // 2))
    return im


# Android launcher-iconen
android = ROOT / "android" / "app" / "src" / "main" / "res"
for d, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    canvas(px, px, 0.84).convert("RGB").save(android / f"mipmap-{d}" / "ic_launcher.png")
    canvas(px, px, 0.84).convert("RGB").save(android / f"mipmap-{d}" / "ic_launcher_round.png")
    fg = int(px * 108 / 48)  # adaptive icon: 108dp met veilige zone 66dp
    canvas(fg, fg, 0.56, transparent=True).save(android / f"mipmap-{d}" / "ic_launcher_foreground.png")
# achtergrondkleur adaptive icon
(android / "values" / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#13517C</color>\n</resources>\n')
bg = android / "drawable" / "ic_launcher_background.xml"
bg.write_text('<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android">\n'
              '    <solid android:color="#13517C" />\n</shape>\n')
fgxml = android / "drawable-v24" / "ic_launcher_foreground.xml"
if fgxml.exists():
    fgxml.unlink()  # standaard Capacitor-vector vervangen door het logo (mipmap)
for f in (android / "mipmap-anydpi-v26").glob("*.xml"):
    f.write_text('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                 '    <background android:drawable="@color/ic_launcher_background"/>\n'
                 '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n')

# Android splash
for p in android.glob("drawable*/splash.png"):
    w, h = Image.open(p).size
    canvas(w, h, 0.6).convert("RGB").save(p)

# iOS
ios = ROOT / "ios" / "App" / "App" / "Assets.xcassets"
canvas(1024, 1024, 0.82).convert("RGB").save(ios / "AppIcon.appiconset" / "AppIcon-512@2x.png")  # geen transparantie toegestaan
for p in (ios / "Splash.imageset").glob("*.png"):
    canvas(2732, 2732, 0.35).convert("RGB").save(p)
print("Iconen en splash-schermen bijgewerkt")
