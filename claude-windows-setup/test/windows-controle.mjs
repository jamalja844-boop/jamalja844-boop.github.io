// Controleert op een wegwerpcomputer dat de installatie klopt en bestaande instellingen behoudt.
// Niet bedoeld voor een gewone computer: "voorbereiden" maakt voorbeeldinstellingen aan.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!process.env.GITHUB_ACTIONS) { console.log('Alleen voor de testcomputer van GitHub.'); process.exit(1); }
const H = os.homedir(), M = path.join(H, '.claude'), S = path.join(M, 'skills'), J = path.join(H, '.claude.json');
const lees = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const tekst = (p) => fs.readFileSync(p, 'utf8');
const vertrouwd = path.join(H, 'vertrouwd project');
let fouten = 0;
const eis = (naam, goed) => { console.log(`${goed ? 'OK  ' : 'FOUT'} ${naam}`); if (!goed) fouten += 1; };

const fase = process.argv[2];
if (fase === 'voorbereiden') {
  for (const [n, t] of [['mijn-skill', 'van mij'], ['api-integratie', 'mijn eigen versie']]) {
    fs.mkdirSync(path.join(S, n), { recursive: true });
    fs.writeFileSync(path.join(S, n, 'SKILL.md'), `---\nname: ${n}\ndescription: eigen Skill\n---\n${t}\n`);
  }
  fs.mkdirSync(vertrouwd, { recursive: true });
  fs.writeFileSync(J, JSON.stringify({ hasCompletedOnboarding: true, mcpServers: { bestaand: { type: 'stdio', command: 'node', args: ['x.js'] } }, projects: { [vertrouwd.split(path.sep).join('/')]: { hasTrustDialogAccepted: true } } }, null, 2));
  fs.writeFileSync(path.join(M, 'settings.json'), JSON.stringify({ theme: 'dark', permissions: { allow: ['Bash(ls:*)'] } }, null, 2));
  console.log('Voorbeeldinstellingen geplaatst'); process.exit(0);
}
const cj = lees(J), st = lees(path.join(M, 'settings.json'));
eis('bestaande MCP-server behouden', cj.mcpServers.bestaand?.args?.[0] === 'x.js');
eis('bestaande instellingen behouden', st.theme === 'dark' && st.permissions.allow[0] === 'Bash(ls:*)');
eis('eigen Skills behouden', tekst(path.join(S, 'mijn-skill/SKILL.md')).includes('van mij') && tekst(path.join(S, 'api-integratie/SKILL.md')).includes('mijn eigen versie'));
if (fase === 'ongewijzigd') {
  eis('controlemodus heeft niets geinstalleerd', Object.keys(cj.mcpServers).length === 1 && fs.readdirSync(S).length === 2 && !fs.existsSync(path.join(M, 'clean-setup')) && !fs.existsSync(`${M}-backups`));
} else {
  eis('drie MCP-servers op gebruikersniveau', ['perplexity', 'firecrawl', 'composio'].every((n) => cj.mcpServers[n]?.type === 'http') && Object.keys(cj.mcpServers).length === 4);
  eis('plugins ingeschakeld', ['playwright', 'posthog', 'feature-dev'].every((n) => st.enabledPlugins?.[`${n}@claude-plugins-official`] === true));
  eis('Skills aanwezig (17 eigen, 2 officiele, 2 bestaande)', fs.readdirSync(S).filter((n) => fs.existsSync(path.join(S, n, 'SKILL.md'))).length === 21);
  const kopieen = fs.readdirSync(`${M}-backups`);
  eis('back-up bevat de oorspronkelijke instellingen', kopieen.length === (fase === 'eerste' ? 1 : 2) && Object.keys(lees(path.join(`${M}-backups`, kopieen.sort()[0], '.claude.json')).mcpServers).length === 1);
  const rapport = tekst(path.join(M, 'clean-setup/rapport.md'));
  eis('rapport zonder fouten', !rapport.includes('- FOUT:'));
  eis('Playwright opent een echte browser', /\| Playwright \|.*echte browser opent/.test(rapport));
  const aangepast = path.join(S, 'clean-seo-content/SKILL.md');
  if (fase === 'eerste') fs.appendFileSync(aangepast, '\nmijn aanvulling\n');
  else eis('eigen aanpassing aan een Skill behouden', tekst(aangepast).includes('mijn aanvulling') && rapport.includes('clean-seo-content: je hebt deze zelf aangepast'));
}
process.exit(fouten ? 1 : 0);
