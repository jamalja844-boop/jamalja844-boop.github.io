"""Kopieert de gedeelde basis naar elk project, zodat iedere applicatie zelfstandig blijft (geen gedeelde map
nodig bij installatie). Uitvoeren na een wijziging in CleanSuite_Common:  python CleanSuite_Common/sync.py"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
PROJECTS = ["CleanSMTP_PRO", "CleanTijdregistratie_PRO", "CleanRittenregistratie_PRO"]
HEADER = "# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.\n"


def copy_tree(src: Path, dst: Path):
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "node_modules"))
    for f in dst.rglob("*.py"):
        f.write_text(HEADER + f.read_text(encoding="utf-8"), encoding="utf-8")
    for f in dst.rglob("*.ts*"):
        f.write_text("// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.\n"
                     + f.read_text(encoding="utf-8"), encoding="utf-8")


# Installatie- en pakketbestanden per applicatie (sjablonen in packaging/, @@NAAM@@ wordt vervangen)
APPS = {
    "CleanSMTP_PRO": {"NAME": "CLEAN SMTP PRO", "DB": "clean_smtp", "PORT": "8110", "SETUP": "CleanSMTP_PRO_Setup", "LABEL": "SMTP"},
    "CleanTijdregistratie_PRO": {"NAME": "CLEAN TIJDREGISTRATIE PRO", "DB": "clean_tijd", "PORT": "8120",
                                 "SETUP": "CleanTijdregistratie_PRO_Setup", "LABEL": "UREN"},
    "CleanRittenregistratie_PRO": {
        "NAME": "CLEAN RITTENREGISTRATIE PRO", "DB": "clean_ritten", "PORT": "8130", "SETUP": "CleanRittenregistratie_PRO_Setup", "LABEL": "RITTEN",
        "WEB_EXTRA": "COPY tests/rit-scenarios.json /src/tests/\n",  # de bouw test de rittenherkenning
        "LINUX_EXTRA": " tesseract-ocr tesseract-ocr-nld tesseract-ocr-eng", "LINUX_EXTRA_NAMES": ", Tesseract OCR",
        "WIN_EXTRA": (
            'Stap "Tesseract OCR controleren (voor foto-herkenning van km-stand, kenteken en bonnen)"\n'
            '$Tess = Get-Command tesseract -ErrorAction SilentlyContinue\n'
            'if (-not $Tess -and -not (Test-Path "C:\\Program Files\\Tesseract-OCR\\tesseract.exe")) {\n'
            '  Write-Host "Zonder Tesseract werkt alles behalve automatische tekstherkenning; u vult dan zelf in." -ForegroundColor Yellow\n'
            '  $ok = Read-Host "Tesseract OCR (gratis, open source) nu installeren via winget? (j/n)"\n'
            '  if ($ok -eq "j" -and (Heeft "winget")) { winget install --id UB-Mannheim.TesseractOCR -e --accept-package-agreements --accept-source-agreements }\n'
            '}\n'),
    },
}
PACK = ROOT / "packaging"
TARGETS = {
    "Installeren.bat": "Installeren.bat", "Start.bat": "Start.bat", "Stop.bat": "Stop.bat", "Backup maken.bat": "Backup maken.bat",
    "scripts/installeren.ps1": "scripts/installeren.ps1", "scripts/serveradres.ps1": "scripts/serveradres.ps1", "scripts/install-linux.sh": "scripts/install-linux.sh",
    "env.example": "backend/.env.example", "database/install_db.sql": "database/install_db.sql",
    "Dockerfile": "Dockerfile", "docker-compose.yml": "docker-compose.yml", "dockerignore": ".dockerignore",
    "gitignore": ".gitignore", "installer/Setup.nsi": "installer/{SETUP}.nsi",
}


def render_packaging(proj: Path, v: dict):
    v = {"LINUX_EXTRA": "", "WEB_EXTRA": "", "LINUX_EXTRA_NAMES": "", "WIN_EXTRA": "", "DIR": proj.name, **v}
    v = {k: val for k, val in v.items()}
    for src, dst in TARGETS.items():
        data = (PACK / src).read_bytes().decode("utf-8")
        for k, val in v.items():
            data = data.replace(f"@@{k}@@", val)
        assert "@@" not in data.replace("@@@", ""), (src, data[data.find("@@") - 20:data.find("@@") + 20])
        out = proj / dst.format(**v)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(data.encode("utf-8"))
        if out.suffix == ".sh":
            out.chmod(0o755)
    try:
        icon = make_icon(v["LABEL"])
    except ImportError:
        print("  (Pillow ontbreekt: pictogrammen niet bijgewerkt)")
        return
    icon.save(proj / "installer" / "app.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    pub = proj / "web" / "public"
    if pub.exists():
        icon.save(pub / "icon-512.png")
        icon.resize((192, 192)).save(pub / "icon-192.png")


def make_icon(label: str):
    """Vierkant app-pictogram: wit Clean-logo op donkerblauw met de korte app-naam (huisstijl)."""
    from PIL import Image, ImageDraw, ImageFont
    size = 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=96, fill=(11, 37, 69, 255))
    logo = Image.open(ROOT / "backend" / "cleancore" / "assets" / "clean-schoonmaakbedrijf-logo-wit.png").convert("RGBA")
    w = int(size * 0.84)
    logo = logo.resize((w, int(logo.height * w / logo.width)), Image.LANCZOS)
    img.alpha_composite(logo, ((size - w) // 2, 120))
    font = None
    for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf"):
        if Path(f).exists():
            font = ImageFont.truetype(f, 64)
            break
    font = font or ImageFont.load_default()
    box = d.textbbox((0, 0), label, font=font)
    tw = box[2] - box[0]
    d.rounded_rectangle(((size - tw) // 2 - 28, 330, (size + tw) // 2 + 28, 420), radius=20, fill=(0, 184, 148, 255))
    d.text(((size - tw) // 2 - box[0], 342), label, font=font, fill=(255, 255, 255, 255))
    return img


if __name__ == "__main__":
    for p in PROJECTS:
        proj = REPO / p
        if not proj.exists():
            continue
        copy_tree(ROOT / "backend" / "cleancore", proj / "backend" / "app" / "core")
        if (ROOT / "web" / "common").exists() and (proj / "web" / "src").exists():
            copy_tree(ROOT / "web" / "common", proj / "web" / "src" / "common")
        render_packaging(proj, APPS[p])
        print("bijgewerkt:", p)
