'use strict';
// Versturen (SMTP) en antwoorden ophalen (IMAP) via je eigen mailbox.
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const db = require('./db');

function transport() {
  const s = db.get().settings.smtp;
  if (!s.host || !s.user) throw new Error('SMTP is nog niet ingesteld (Instellingen → E-mail).');
  return nodemailer.createTransport({
    host: s.host, port: +s.port || 587, secure: !!s.secure,
    auth: { user: s.user, pass: s.pass }
  });
}

async function verifySmtp() { await transport().verify(); return true; }

async function send({ to, subject, text, inReplyTo }) {
  const st = db.get().settings;
  const from = `"${st.senderName || st.company}" <${st.smtp.from || st.smtp.user}>`;
  const info = await transport().sendMail({
    from, to, subject, text,
    ...(inReplyTo ? { inReplyTo, references: inReplyTo } : {}),
    headers: { 'List-Unsubscribe': `<mailto:${st.smtp.from || st.smtp.user}?subject=afmelden>` }
  });
  return info.messageId;
}

function imapClient() {
  const s = db.get().settings.imap;
  if (!s.host || !s.user) throw new Error('IMAP is nog niet ingesteld (Instellingen → E-mail).');
  return new ImapFlow({ host: s.host, port: +s.port || 993, secure: s.secure !== false, auth: { user: s.user, pass: s.pass }, logger: false });
}

async function verifyImap() {
  const c = imapClient(); await c.connect(); await c.logout(); return true;
}

// Haalt berichten op van de laatste dagen afkomstig van bekende prospects.
async function fetchReplies({ sinceDays = 14 } = {}) {
  const data = db.get();
  const known = new Map();
  for (const p of data.prospects) if (p.email) known.set(p.email.toLowerCase(), p);
  const seen = new Set(data.replies.map(r => r.messageId));
  const sentIds = new Map(data.drafts.filter(d => d.messageId).map(d => [d.messageId, d]));
  const c = imapClient();
  const found = [];
  await c.connect();
  const lock = await c.getMailboxLock('INBOX');
  try {
    const since = new Date(Date.now() - sinceDays * 86400000);
    const uids = await c.search({ since }, { uid: true });
    for (const uid of (uids || []).slice(-200)) {
      const msg = await c.fetchOne(uid, { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const m = await simpleParser(msg.source);
      const from = (m.from?.value?.[0]?.address || '').toLowerCase();
      const mid = m.messageId || `${uid}@imap`;
      if (seen.has(mid)) continue;
      const refs = [m.inReplyTo, ...(Array.isArray(m.references) ? m.references : [m.references])].filter(Boolean);
      const viaThread = refs.map(r => sentIds.get(r)).find(Boolean);
      const prospect = known.get(from) || (viaThread && data.prospects.find(p => p.id === viaThread.prospectId));
      if (!prospect) continue;
      found.push({
        messageId: mid, prospectId: prospect.id, from, subject: m.subject || '',
        text: (m.text || '').split(/\n\s*(Op .* schreef|On .* wrote|-----Original Message)/)[0].trim().slice(0, 4000),
        date: (m.date || new Date()).toISOString()
      });
    }
  } finally { lock.release(); await c.logout().catch(() => {}); }
  return found;
}

module.exports = { send, verifySmtp, verifyImap, fetchReplies };
