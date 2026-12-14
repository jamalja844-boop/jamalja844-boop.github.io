"""Maakt het programma-icoon (clean-sales.ico + .png): donkerblauw vlak met gouden 'C'."""
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
S = 1024
NAVY, GOLD, GOLD2 = (14, 27, 46), (201, 162, 92), (232, 207, 150)

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle((32, 32, S - 32, S - 32), radius=220, fill=NAVY)
d.rounded_rectangle((32, 32, S - 32, S - 32), radius=220, outline=GOLD, width=18)
# Gouden 'C' als dikke boog
box = (250, 250, S - 250, S - 250)
d.arc(box, start=40, end=320, fill=GOLD, width=120)
# Glinster rechtsboven
cx, cy, r = 742, 300, 70
d.polygon([(cx, cy - r), (cx + 18, cy - 18), (cx + r, cy), (cx + 18, cy + 18),
           (cx, cy + r), (cx - 18, cy + 18), (cx - r, cy), (cx - 18, cy - 18)], fill=GOLD2)

img.save(HERE / "clean-sales.png")
img.save(HERE / "clean-sales.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icoon gemaakt")
