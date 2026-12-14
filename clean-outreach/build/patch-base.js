'use strict';
// Zet het Clean-icoon en de versie-info in de Windows Node-basis, vóór pkg de app erin verpakt.
// Gebruik: node build/patch-base.js  → build/.base/node-win-x64.exe (pkg via PKG_NODE_PATH)
const fs = require('fs');
const path = require('path');
const os = require('os');
const ResEdit = require('resedit');
const pkg = require('../package.json');

const NODE = 'v22.23.5';
const cacheRoot = process.env.PKG_CACHE_PATH || path.join(os.homedir(), '.pkg-cache');
const src = fs.readdirSync(cacheRoot).map(d => path.join(cacheRoot, d, `fetched-${NODE}-win-x64`)).find(fs.existsSync);
if (!src) { console.error(`Basis ${NODE}-win-x64 niet gevonden in ${cacheRoot}. Draai eerst één keer "npm run build:win:plain".`); process.exit(1); }

const out = path.join(__dirname, '.base', 'node-win-x64.exe');
fs.mkdirSync(path.dirname(out), { recursive: true });

const exe = ResEdit.NtExecutable.from(fs.readFileSync(src), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'out', 'icon.ico')));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));

const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const [a, b, c] = pkg.version.split('.').map(Number);
vi.setFileVersion(a, b, c, 0, 1033);
vi.setProductVersion(a, b, c, 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, {
  CompanyName: 'Clean Schoonmaakbedrijf B.V.',
  FileDescription: 'Clean Outreach',
  ProductName: 'Clean Outreach',
  InternalName: 'CleanOutreach',
  OriginalFilename: 'CleanOutreach.exe',
  LegalCopyright: '© Clean Schoonmaakbedrijf B.V.'
});
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(out, Buffer.from(exe.generate()));
console.log('Basis met icoon gemaakt:', out);
