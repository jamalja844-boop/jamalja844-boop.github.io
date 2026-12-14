#!/usr/bin/env python3
"""Maakt het app-icoon en de installer-afbeeldingen uit build/logo.png (Pillow)."""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
BLUE, TEAL = (18, 81, 124), (16, 185, 164)
FONT = '/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf'

def font(sz):
    try: return ImageFont.truetype(FONT, sz)
    except OSError: return ImageFont.load_default()

logo = Image.open(os.path.join(HERE, 'logo.png')).convert('RGBA')
roof = logo.crop((112, 12, 350, 80)); roof = roof.crop(roof.getbbox())

# App-icoon (wit afgerond vlak, daken + CLEAN)
S = 1024
ic = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(ic)
d.rounded_rectangle((24, 24, S - 24, S - 24), radius=210, fill='white', outline=(225, 231, 237), width=10)
w = int(S * 0.8); r = roof.resize((w, int(roof.height * w / roof.width)), Image.LANCZOS)
y = int(S * 0.2); ic.alpha_composite(r, ((S - w) // 2, y))
f = font(230); t = 'CLEAN'; tb = d.textbbox((0, 0), t, font=f)
d.text(((S - (tb[2] - tb[0])) // 2 - tb[0], y + r.height + 40), t, font=f, fill=BLUE)
d.rounded_rectangle((S * 0.3, S - 175, S * 0.7, S - 143), radius=16, fill=TEAL)
ic.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, 'icon.ico'),
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
ic.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, 'icon-256.png'))

# Installer-kopbalk 150x57
h = Image.new('RGB', (150, 57), 'white'); l = logo.copy(); l.thumbnail((140, 52), Image.LANCZOS)
h.paste(l, ((150 - l.width) // 2, (57 - l.height) // 2), l); h.save(os.path.join(OUT, 'header.bmp'))

# Welkom/afsluiten zijbalk 164x314
W, H = 164, 314
side = Image.new('RGB', (W, H), 'white'); sd = ImageDraw.Draw(side)
l = logo.copy(); l.thumbnail((148, 80), Image.LANCZOS); side.paste(l, ((W - l.width) // 2, 44), l)
sd.rectangle((0, H - 114, W, H - 110), fill=TEAL); sd.rectangle((0, H - 110, W, H), fill=BLUE)
sd.text((14, H - 98), 'Clean Outreach', font=font(19), fill='white')
for i, line in enumerate(['AI-acquisitie via', 'Claude Code', '', 'Zeist · 030-2378037']):
    sd.text((14, H - 70 + i * 15), line, font=font(13), fill=(220, 232, 242))
side.save(os.path.join(OUT, 'side.bmp'))
print('Afbeeldingen gemaakt in', OUT)
