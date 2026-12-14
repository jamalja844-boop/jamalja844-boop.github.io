'use strict';
// Eenvoudige, robuuste JSON-opslag in de gebruikersmap (Windows: %APPDATA%\CleanOutreach).
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const DATA_DIR = process.env.CLEAN_OUTREACH_DATA ||
  (process.platform === 'win32'
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'CleanOutreach')
    : path.join(os.homedir(), '.clean-outreach'));
const FILE = path.join(DATA_DIR, 'data.json');

const DEFAULTS = {
  settings: {
    company: 'Clean Schoonmaakbedrijf B.V.',
    senderName: 'Clean Schoonmaakbedrijf',
    website: 'https://www.cleanschoonmaakbedrijf.nl',
    signature: 'Met vriendelijke groet,\n\nClean Schoonmaakbedrijf B.V.\nLaan van Vollenhove 2081, 3706 GS Zeist\nT 030-2378037 · M 06-17982220\ninfo@cleanschoonmaakbedrijf.nl · www.cleanschoonmaakbedrijf.nl',
    optOut: 'Geen interesse? Antwoord met "afmelden" en u hoort niets meer van ons.',
    smtp: { host: '', port: 587, secure: false, user: '', pass: '', from: 'info@cleanschoonmaakbedrijf.nl' },
    imap: { host: '', port: 993, secure: true, user: '', pass: '' },
    claudePath: '',
    claudeModel: '',
    loopMinutes: 15,
    dailyDraftLimit: 20,
    dailySendLimit: 30,
    followUpDays: 4,
    enrichPerCycle: 5,
    autoStartLoop: false
  },
  brief: { profile: '', trainedAt: null, source: '' },
  prospects: [],
  drafts: [],
  replies: [],
  log: [],
  counters: {}
};

let data = null;
let saveTimer = null;

function deepMerge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra === undefined ? base : extra;
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    out[k] = (k in base) ? deepMerge(base[k], extra[k]) : extra[k];
  }
  return out;
}

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let stored = {};
  if (fs.existsSync(FILE)) {
    try { stored = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
    catch (e) {
      const bak = FILE + '.corrupt-' + Date.now();
      fs.copyFileSync(FILE, bak);
      console.error('Gegevensbestand was beschadigd, kopie bewaard als', bak);
    }
  }
  data = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), stored);
  return data;
}

function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
}
function save() { if (!saveTimer) saveTimer = setTimeout(saveNow, 300); }

const id = () => crypto.randomBytes(6).toString('hex');
const today = () => new Date().toISOString().slice(0, 10);

function bump(key, n = 1) {
  const d = today();
  data.counters[d] = data.counters[d] || {};
  data.counters[d][key] = (data.counters[d][key] || 0) + n;
  save();
}
function countToday(key) { return (data.counters[today()] || {})[key] || 0; }

function log(type, message, extra) {
  data.log.unshift({ id: id(), at: new Date().toISOString(), type, message, ...(extra || {}) });
  if (data.log.length > 500) data.log.length = 500;
  save();
}

module.exports = { load, save, saveNow, get: () => data, id, log, bump, countToday, today, DATA_DIR, FILE };
