import nodemailer from "nodemailer";
import sanitizeHtml from "sanitize-html";
import { db } from "./db";
import { decrypt, encrypt, randomToken } from "./crypto";
import { getSecret, getSetting } from "./settings";
import { bad } from "./http";
import { COMPANY } from "@/shared/constants";
import type { Mailbox } from "@/generated/prisma/client";

export const PRESETS: Record<string, { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; smtpSecure: boolean }> = {
  GMAIL: { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465, smtpSecure: true },
  M365: { imapHost: "outlook.office365.com", imapPort: 993, smtpHost: "smtp.office365.com", smtpPort: 587, smtpSecure: false },
};
type OAuth = { access: string; refresh: string; expires: number };
/** Haalt een geldig toegangstoken op en vernieuwt het zo nodig bij Google of Microsoft. */
export async function refreshOAuth(provider: "google" | "microsoft", tok: OAuth, save: (t: OAuth) => Promise<unknown>): Promise<string> {
  if (tok.expires > Date.now() + 60e3) return tok.access;
  const key = provider === "google" ? "oauthGoogle" : "oauthMicrosoft"; const s = (await getSetting(key)) as { clientId: string; tenant?: string }; const secret = await getSecret(key);
  const url = provider === "google" ? "https://oauth2.googleapis.com/token" : `https://login.microsoftonline.com/${s.tenant || "common"}/oauth2/v2.0/token`;
  const r = await fetch(url, { method: "POST", signal: AbortSignal.timeout(20000), headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: s.clientId, client_secret: secret ?? "", grant_type: "refresh_token", refresh_token: tok.refresh }) });
  const j = (await r.json()) as any; if (!r.ok) throw new Error(`Aanmelding verlopen, koppel het account opnieuw (${j.error_description ?? j.error ?? r.status})`.slice(0, 300));
  const n = { access: j.access_token, refresh: j.refresh_token ?? tok.refresh, expires: Date.now() + j.expires_in * 1000 }; await save(n); return n.access;
}
export async function mailboxToken(m: Mailbox) {
  if (!m.oauthEnc) return null;
  return refreshOAuth(m.provider === "GMAIL" ? "google" : "microsoft", JSON.parse(decrypt(m.oauthEnc)), (t) => db.mailbox.update({ where: { id: m.id }, data: { oauthEnc: encrypt(JSON.stringify(t)) } }));
}
export async function transport(m: Mailbox) {
  const p = PRESETS[m.provider]; const token = await mailboxToken(m); const host = m.smtpHost ?? p?.smtpHost; if (!host) throw bad("Vul de SMTP-server van deze mailbox in");
  const port = m.smtpPort ?? p?.smtpPort ?? 587, secure = p && !m.smtpHost ? p.smtpSecure : m.smtpSecure;
  return nodemailer.createTransport({ host, port, secure, requireTLS: !secure && port !== 25 && !process.env.ALLOW_PLAIN_MAIL, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000,
    auth: token ? { type: "OAuth2", user: m.email, accessToken: token } : m.passwordEnc ? { user: m.username || m.email, pass: decrypt(m.passwordEnc) } : undefined } as any);
}
export async function defaultMailbox() { return (await db.mailbox.findFirst({ where: { active: true, isDefault: true } })) ?? (await db.mailbox.findFirst({ where: { active: true }, orderBy: { createdAt: "asc" } })); }

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const linkify = (s: string) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#1668B8">${u}</a>`);
export function mailHtml(text: string, signature?: string | null, button?: { label: string; url: string }) {
  const body = text.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${linkify(p).replace(/\n/g, "<br>")}</p>`).join("");
  const btn = button ? `<p style="margin:22px 0"><a href="${esc(button.url)}" style="background:#1668B8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>` : "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1c2b38;max-width:620px">${body}${btn}${signature ? `<p style="margin:18px 0 0;color:#4b5b69;font-size:13px">${linkify(signature).replace(/\n/g, "<br>")}</p>` : ""}</div>`;
}
export const cleanHtml = (h: string) => sanitizeHtml(h, { allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "span", "center", "font"]), allowedAttributes: { "*": ["style", "align", "width", "height", "color"], a: ["href", "target", "rel"], img: ["src", "alt", "width", "height"] }, allowedSchemes: ["http", "https", "mailto", "tel"], allowedSchemesByTag: { img: ["data", "cid"] },
  allowedStyles: { "*": { color: [/^.{1,40}$/], "font-weight": [/^.{1,10}$/], "text-align": [/^\w+$/], "font-size": [/^[\d.]+(px|pt|em|%)$/], "background-color": [/^[#\w(),.\s%]+$/], padding: [/^[\d.\spxem%]+$/], margin: [/^[\d.\spxemauto%]+$/] } }, transformTags: { a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer nofollow" }) } });

export type Attach = { filename: string; content: Buffer; contentType: string };
export type SendOpts = { mailboxId?: string | null; to: string[]; cc?: string[]; subject: string; text: string; attachments?: Attach[]; inReplyTo?: string | null; threadKey?: string | null; customerId?: string | null; dealId?: string | null; quoteId?: string | null; auto?: boolean; userId?: string | null; button?: { label: string; url: string }; documentIds?: { id: string; name: string; size: number; mime: string }[] };
/** Verstuurt een e-mail vanuit een gekoppelde mailbox en legt deze vast. Er is geen stille mislukking: fouten komen altijd terug bij de gebruiker. */
export async function sendMail(o: SendOpts) {
  const m = o.mailboxId ? await db.mailbox.findUnique({ where: { id: o.mailboxId } }) : await defaultMailbox();
  if (!m || !m.active) throw bad("Er is nog geen mailbox gekoppeld. Voeg er een toe bij Instellingen, E-mail.");
  if (!o.to.length) throw bad("Er is geen ontvanger ingevuld");
  const messageId = `<${randomToken(18)}@${m.email.split("@")[1] ?? "clean"}>`; const sig = m.signature ?? "";
  const row = await db.email.create({ data: { mailboxId: m.id, direction: "UIT", status: "VERZENDEN", messageId, inReplyTo: o.inReplyTo, threadKey: o.threadKey ?? messageId, fromName: m.name, fromEmail: m.email, to: o.to, cc: o.cc ?? [], subject: o.subject, text: o.text + (sig ? `\n\n${sig}` : ""), html: mailHtml(o.text, sig, o.button), seen: true, auto: !!o.auto, customerId: o.customerId, dealId: o.dealId, quoteId: o.quoteId, createdById: o.userId, attachments: (o.documentIds ?? o.attachments?.map((a) => ({ name: a.filename, size: a.content.length, mime: a.contentType })) ?? []) as any } });
  try {
    const t = await transport(m);
    await t.sendMail({ from: { name: m.name, address: m.email }, to: o.to, cc: o.cc, subject: o.subject, text: o.text + (o.button ? `\n\n${o.button.label}: ${o.button.url}` : "") + (sig ? `\n\n${sig}` : ""), html: mailHtml(o.text, sig, o.button), messageId, inReplyTo: o.inReplyTo ?? undefined, references: o.inReplyTo ? [o.inReplyTo] : undefined, attachments: o.attachments, headers: o.auto ? { "Auto-Submitted": "auto-generated" } : undefined });
    return await db.email.update({ where: { id: row.id }, data: { status: "VERZONDEN", sentAt: new Date() } });
  } catch (e) {
    const msg = (e as Error).message.slice(0, 400); await db.email.update({ where: { id: row.id }, data: { status: "MISLUKT", error: msg } });
    throw bad(`De e-mail is niet verzonden: ${msg}`);
  }
}
export async function sendSystemMail(to: string, subject: string, text: string) {
  const m = await defaultMailbox(); if (!m) throw bad("Geen mailbox gekoppeld");
  const t = await transport(m); await t.sendMail({ from: { name: COMPANY.name, address: m.email }, to, subject, text, html: mailHtml(text) });
}
export async function fillTemplate(key: string, vars: Record<string, string>) {
  const t = await db.mailTemplate.findUnique({ where: { key } }); if (!t) throw bad(`E-mailsjabloon "${key}" bestaat niet meer. Maak het opnieuw aan bij Instellingen, E-mail.`);
  const f = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? ""); return { subject: f(t.subject), text: f(t.body) };
}
