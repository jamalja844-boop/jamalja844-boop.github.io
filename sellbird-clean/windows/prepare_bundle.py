"""Zet de bestanden klaar die in Clean Sales.exe worden meegeleverd.

    python prepare_bundle.py <pad-naar-sellbird-checkout>

Maakt naast dit script:
  nl/index.html   het Nederlandse dashboard
  defaults/       standaardbestanden voor de gebruikersmap (prompts, skills, config)
"""
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLEAN = HERE.parent
sellbird = Path(sys.argv[1]).resolve()

for d in ("nl", "defaults"):
    shutil.rmtree(HERE / d, ignore_errors=True)
(HERE / "nl").mkdir()
shutil.copyfile(CLEAN / "dashboard" / "index.html", HERE / "nl" / "index.html")

dst = HERE / "defaults"
for pattern in ("prompts/*.md", "skills/*.md", "sellbird.yaml", ".env.example"):
    for src in sellbird.glob(pattern):
        target = dst / src.relative_to(sellbird)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)
shutil.copyfile(CLEAN / "config" / "sellbird.local.yaml", dst / "sellbird.local.yaml")
for name in ("email_rules.md", "product_knowledge.md"):
    shutil.copyfile(CLEAN / "skills" / name, dst / "skills" / name)
print("Bundel klaar:", sorted(p.relative_to(HERE).as_posix() for p in dst.rglob("*") if p.is_file())[:8], "...")
