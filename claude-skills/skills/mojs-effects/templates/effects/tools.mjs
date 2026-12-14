// tools.mjs — start een script van de studio-skills, waar die ook staan:
// naast dit sjabloon (repo), in $CLAUDE_SKILLS_DIR of in ~/.claude/skills. Werkt op macOS, Linux en Windows.
// Gebruik (in package.json): node tools.mjs hyperframes-video/scripts/render-html.mjs --input index.html ...
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [rel, ...args] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  process.env.CLAUDE_SKILLS_DIR && path.join(process.env.CLAUDE_SKILLS_DIR, rel),
  path.resolve(here, '..', '..', '..', rel),
  path.join(homedir(), '.claude', 'skills', rel),
].filter(Boolean);
const script = candidates.find((p) => existsSync(p));
if (!script) {
  console.error(`Niet gevonden: ${rel}\nInstalleer de skills (install.sh) of zet CLAUDE_SKILLS_DIR naar je skills-map.`);
  process.exit(2);
}
const r = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
process.exit(r.status ?? 1);
