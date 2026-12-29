import { z } from "zod";
import QRCode from "qrcode";
import { revokeAll } from "../claude/oauth";
import { db } from "../db";
import { bad, forbidden, HttpError, json, notFound, route } from "../http";
import { COOKIE, cookieHeader, createSession, permsFor, readToken, resolveSession } from "../auth";
import { decrypt, encrypt, hashPassword, newTotpSecret, passwordProblem, randomToken, sha256, verifyPassword, verifyTotp } from "../crypto";
import { rateLimit, refund } from "../redis";
import { appUrl, audit, SYSTEM } from "../util";
import { getSetting } from "../settings";
import { sendSystemMail } from "../mailer";
import { ROLE_PERMISSIONS } from "@/shared/permissions";

const kind = z.enum(["web", "desktop", "mobile"]).default("web");
const pw = z.string().max(200).superRefine((v, c) => { const p = passwordProblem(v); if (p) c.addIssue({ code: "custom", message: p }); });
const me = async (u: { id: string; name: string; email: string; role: string; customerId: string | null; totpEnabled: boolean; mustChangePw: boolean; preferences: any; dashboardLayout: any }) => ({
  user: { id: u.id, name: u.name, email: u.email, role: u.role, customerId: u.customerId, totpEnabled: u.totpEnabled, mustChangePw: u.mustChangePw, preferences: u.preferences, dashboardLayout: u.dashboardLayout, employeeId: (await db.employee.findUnique({ where: { userId: u.id }, select: { id: true } }))?.id ?? null },
  permissions: await permsFor(u.role), require2fa: (await getSetting("security")).require2fa && !u.totpEnabled && u.role !== "KLANT", company: await getSetting("company"), env: process.env.APP_ENV ?? "production" });

route("GET", "/auth/state", "public", async () => ({ setupRequired: (await db.user.count()) === 0, tokenRequired: !!process.env.SETUP_TOKEN, env: process.env.APP_ENV ?? "production", version: "1.0.0" }), "Status van de server");
route("POST", "/auth/setup", "public", async (c) => {
  const b = await c.body(z.object({ name: z.string().min(2, "Vul uw naam in"), email: z.email("Ongeldig e-mailadres"), password: pw, setupToken: z.string().optional() }));
  if (!(await rateLimit(`setup:${c.ip}`, 10, 900))) throw new HttpError(429, "Te veel pogingen. Probeer het over 15 minuten opnieuw.");
  if (process.env.SETUP_TOKEN && b.setupToken !== process.env.SETUP_TOKEN) throw forbidden("De installatiecode klopt niet. U vindt deze in de uitvoer van het installatiescript.");
  const passwordHash = await hashPassword(b.password);
  const u = await db.$transaction(async (tx) => { await tx.$executeRaw`SELECT pg_advisory_xact_lock(4242)`; if (await tx.user.count()) throw bad("Het systeem is al ingericht"); return tx.user.create({ data: { name: b.name, email: b.email.toLowerCase(), passwordHash, role: "BEHEERDER" } }); });
  await audit({ ...SYSTEM, id: u.id, name: u.name }, "INSTALLATIE", "users", u.id, "Eerste beheerder aangemaakt", undefined, c.ip);
  const s = await createSession(u.id, "web", c.ip, c.req.headers.get("user-agent")); return json({ ok: true }, 200, { "set-cookie": cookieHeader(s.token) });
}, "Eerste beheerder aanmaken (alleen bij een lege database)");
const DUMMY = "scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
route("POST", "/auth/login", "public", async (c) => {
  const b = await c.body(z.object({ email: z.string().max(200), password: z.string().max(200), kind })); const email = b.email.trim().toLowerCase();
  if (!(await rateLimit(`login:${c.ip}`, 30, 900)) || !(await rateLimit(`login:${email}`, 10, 900))) throw new HttpError(429, "Te veel inlogpogingen. Probeer het over 15 minuten opnieuw.");
  const u = await db.user.findUnique({ where: { email } }); const ok = await verifyPassword(b.password, u?.passwordHash ?? DUMMY);
  if (!u || !ok || !u.active || (u.lockedUntil && u.lockedUntil > new Date())) {
    if (u && !ok) { const n = u.failedLogins + 1; await db.user.update({ where: { id: u.id }, data: { failedLogins: n, lockedUntil: n >= 8 ? new Date(Date.now() + 15 * 60e3) : null } }); await audit({ ...SYSTEM, name: email }, "INLOGFOUT", "users", u.id, "Mislukte inlogpoging", undefined, c.ip); }
    throw new HttpError(401, "E-mailadres of wachtwoord klopt niet");
  }
  await Promise.all([refund(`login:${c.ip}`), refund(`login:${email}`)]);
  await db.user.update({ where: { id: u.id }, data: { failedLogins: 0, lockedUntil: null, ...(!u.totpEnabled && { lastLoginAt: new Date() }) } });
  const s = await createSession(u.id, b.kind, c.ip, c.req.headers.get("user-agent"), u.totpEnabled);
  if (!u.totpEnabled) await audit({ ...SYSTEM, id: u.id, name: u.name }, "INGELOGD", "users", u.id, `Ingelogd (${b.kind})`, undefined, c.ip);
  return json({ need2fa: u.totpEnabled, ...(b.kind === "mobile" && { token: s.token }) }, 200, b.kind === "mobile" ? {} : { "set-cookie": cookieHeader(s.token) });
}, "Inloggen; mobiele apps krijgen een token terug");
route("POST", "/auth/2fa", "public", async (c) => {
  const { code } = await c.body(z.object({ code: z.string().min(6).max(20) })); const { token } = readToken(c.req); const s = token ? await resolveSession(token, true) : null;
  if (!s || !s.pending2fa || !s.user.totpSecret) throw new HttpError(401, "Log opnieuw in"); if (!(await rateLimit(`2fa:${s.userId}`, 8, 600))) throw new HttpError(429, "Te veel pogingen. Wacht 10 minuten.");
  let ok = verifyTotp(decrypt(s.user.totpSecret), code);
  if (!ok) { const h = sha256(code.replace(/[\s-]/g, "").toUpperCase()); if (s.user.recoveryCodes.includes(h)) { ok = true; await db.user.update({ where: { id: s.userId }, data: { recoveryCodes: s.user.recoveryCodes.filter((x) => x !== h) } }); } }
  if (!ok) throw new HttpError(401, "De code klopt niet");
  const n = await createSession(s.userId, s.kind, c.ip, c.req.headers.get("user-agent")); await db.session.delete({ where: { id: s.id } }); await db.user.update({ where: { id: s.userId }, data: { lastLoginAt: new Date() } });
  await audit({ ...SYSTEM, id: s.userId, name: s.user.name }, "INGELOGD", "users", s.userId, `Ingelogd met tweestapsverificatie (${s.kind})`, undefined, c.ip);
  return json({ ok: true, ...(s.kind === "mobile" && { token: n.token }) }, 200, s.kind === "mobile" ? {} : { "set-cookie": cookieHeader(n.token) });
}, "Tweestapsverificatie bij inloggen");
route("POST", "/auth/logout", "public", async (c) => { const { token } = readToken(c.req); if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } }); return json({ ok: true }, 200, { "set-cookie": cookieHeader(null) }); }, "Uitloggen");
route("GET", "/auth/me", "auth", async (c) => { if (!c.user.id) throw forbidden("Alleen voor gebruikers"); return me(await db.user.findUniqueOrThrow({ where: { id: c.user.id } })); }, "Ingelogde gebruiker en rechten");
route("PATCH", "/auth/me", "auth", async (c) => {
  const b = await c.body(z.object({ name: z.string().min(2).max(100).optional(), phone: z.string().max(40).nullable().optional(), preferences: z.record(z.string(), z.any()).optional(), dashboardLayout: z.any().optional() })); const old = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } });
  return me(await db.user.update({ where: { id: old.id }, data: { ...b, preferences: b.preferences ? { ...(old.preferences as object), ...b.preferences } : undefined } }));
}, "Eigen profiel, thema en dashboardindeling opslaan");
route("POST", "/auth/password", "auth", async (c) => {
  const b = await c.body(z.object({ current: z.string(), password: pw })); const u = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } });
  if (!(await verifyPassword(b.current, u.passwordHash))) throw bad("Het huidige wachtwoord klopt niet");
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(b.password), mustChangePw: false } }); await db.session.deleteMany({ where: { userId: u.id, id: { not: c.user.sessionId } } }); await revokeAll(u.id, "nieuw wachtwoord"); await audit(c.user, "WACHTWOORD", "users", u.id, "Wachtwoord gewijzigd", undefined, c.ip); return { ok: true };
}, "Wachtwoord wijzigen (logt andere apparaten uit)");
route("POST", "/auth/forgot", "public", async (c) => {
  const { email } = await c.body(z.object({ email: z.email("Ongeldig e-mailadres") })); if (!(await rateLimit(`forgot:${c.ip}`, 5, 900))) throw new HttpError(429, "Te veel aanvragen. Probeer het later opnieuw.");
  const u = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  if (u?.active) { const t = randomToken(); await db.passwordReset.create({ data: { userId: u.id, tokenHash: sha256(t), expiresAt: new Date(Date.now() + 3600e3) } });
    await sendSystemMail(u.email, "Nieuw wachtwoord instellen", `Beste ${u.name},\n\nVia deze link stelt u een nieuw wachtwoord in. De link is één uur geldig.\n\n${appUrl(`/wachtwoord?token=${t}`)}\n\nHeeft u dit niet aangevraagd? Dan hoeft u niets te doen.`).catch((e) => console.error("resetmail:", e.message)); }
  return { ok: true };
}, "Wachtwoordherstel aanvragen");
route("POST", "/auth/reset", "public", async (c) => {
  const b = await c.body(z.object({ token: z.string(), password: pw })); if (!(await rateLimit(`reset:${c.ip}`, 10, 900))) throw new HttpError(429, "Te veel pogingen");
  const r = await db.passwordReset.findUnique({ where: { tokenHash: sha256(b.token) }, include: { user: true } }); if (!r || r.usedAt || r.expiresAt < new Date()) throw bad("Deze link is verlopen of al gebruikt. Vraag een nieuwe aan.");
  await db.$transaction([db.user.update({ where: { id: r.userId }, data: { passwordHash: await hashPassword(b.password), mustChangePw: false, failedLogins: 0, lockedUntil: null } }), db.passwordReset.update({ where: { id: r.id }, data: { usedAt: new Date() } }), db.session.deleteMany({ where: { userId: r.userId } })]); await revokeAll(r.userId, "nieuw wachtwoord");
  await audit({ ...SYSTEM, id: r.userId, name: r.user.name }, "WACHTWOORD", "users", r.userId, "Wachtwoord hersteld via e-mail", undefined, c.ip); return { ok: true };
}, "Nieuw wachtwoord instellen");
route("POST", "/auth/2fa/setup", "auth", async (c) => { const u = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } }); if (u.totpEnabled) throw bad("Tweestapsverificatie staat al aan"); const s = newTotpSecret(); await db.user.update({ where: { id: u.id }, data: { totpSecret: encrypt(s) } });
  const uri = `otpauth://totp/${encodeURIComponent(`CLEAN CRM PRO:${u.email}`)}?secret=${s}&issuer=${encodeURIComponent("CLEAN CRM PRO")}`; return { sleutel: s, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) }; }, "Tweestapsverificatie voorbereiden");
route("POST", "/auth/2fa/enable", "auth", async (c) => { const { code } = await c.body(z.object({ code: z.string() })); const u = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } }); if (!u.totpSecret || !verifyTotp(decrypt(u.totpSecret), code)) throw bad("De code klopt niet");
  const codes = Array.from({ length: 8 }, () => randomToken(8).replace(/[-_]/g, "X").toUpperCase().slice(0, 10)); await db.user.update({ where: { id: u.id }, data: { totpEnabled: true, recoveryCodes: codes.map(sha256) } }); await audit(c.user, "2FA", "users", u.id, "Tweestapsverificatie ingeschakeld", undefined, c.ip); return { codes }; }, "Tweestapsverificatie inschakelen");
route("POST", "/auth/2fa/disable", "auth", async (c) => { const { password } = await c.body(z.object({ password: z.string() })); const u = await db.user.findUniqueOrThrow({ where: { id: c.user.id! } }); if (!(await verifyPassword(password, u.passwordHash))) throw bad("Het wachtwoord klopt niet"); await db.user.update({ where: { id: u.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: [] } }); await audit(c.user, "2FA", "users", u.id, "Tweestapsverificatie uitgeschakeld", undefined, c.ip); return { ok: true }; }, "Tweestapsverificatie uitschakelen");
route("GET", "/auth/sessions", "auth", async (c) => (await db.session.findMany({ where: { userId: c.user.id!, pending2fa: false, expiresAt: { gt: new Date() } }, orderBy: { lastUsedAt: "desc" } })).map((s) => ({ id: s.id, kind: s.kind, userAgent: s.userAgent, ip: s.ip, lastUsedAt: s.lastUsedAt, current: s.id === c.user.sessionId })), "Ingelogde apparaten");
route("DELETE", "/auth/sessions/:id", "auth", async (c) => { await db.session.deleteMany({ where: { id: c.params.id, userId: c.user.id! } }); return { ok: true }; }, "Apparaat uitloggen");
route("DELETE", "/auth/push", "auth", async (c) => { const b = await c.body(z.object({ token: z.string().max(300) })); await db.pushDevice.deleteMany({ where: { token: b.token, userId: c.user.id! } }); return { ok: true }; }, "Toestel afmelden voor pushmeldingen");
/** De mobiele app opent hiermee een CRM-scherm in de app, zonder opnieuw in te loggen. De app stuurt zijn eigen token mee; een link van buiten kan dat niet, dus niemand kan u zo ongemerkt in een ander account zetten. */
route("GET", "/auth/app", "auth", async (c) => { const { token, cookie } = readToken(c.req); if (!token || cookie || !c.user.sessionId) throw forbidden("Alleen vanuit de mobiele app"); const n = c.q("naar") ?? "/"; return new Response(null, { status: 302, headers: { location: /^\/(?!\/)[^\\\s]*$/.test(n) && !n.startsWith("/api/") ? n : "/", "set-cookie": cookieHeader(token), "cache-control": "no-store" } }); }, "CRM-scherm openen vanuit de mobiele app");
route("POST", "/auth/push", "auth", async (c) => { const b = await c.body(z.object({ token: z.string().max(300), platform: z.string().max(20) })); await db.pushDevice.upsert({ where: { token: b.token }, create: { ...b, userId: c.user.id! }, update: { userId: c.user.id! } }); return { ok: true }; }, "Toestel aanmelden voor pushmeldingen");

// ── Gebruikersbeheer ──
const roleZ = z.enum(Object.keys(ROLE_PERMISSIONS) as [string, ...string[]]);
const userBody = z.object({ name: z.string().min(2, "Naam is verplicht"), email: z.email("Ongeldig e-mailadres"), role: roleZ, phone: z.string().nullable().optional(), active: z.boolean().default(true), customerId: z.string().nullable().optional(), password: z.string().optional() });
const pub = { id: true, name: true, email: true, role: true, active: true, phone: true, totpEnabled: true, lastLoginAt: true, customerId: true, customer: { select: { id: true, name: true } }, employee: { select: { id: true, firstName: true, lastName: true } }, createdAt: true } as const;
route("GET", "/users", "settings.read", async () => db.user.findMany({ select: pub, orderBy: { name: "asc" } }), "Gebruikers");
export async function createUser(b: { name: string; email: string; role: string; phone?: string | null; customerId?: string | null; password?: string }, invite: boolean) {
  if (b.role === "KLANT" && !b.customerId) throw bad("Kies voor een klantaccount de bijbehorende klant"); if (b.password) { const p = passwordProblem(b.password); if (p) throw bad(p); }
  const u = await db.user.create({ data: { name: b.name, email: b.email.toLowerCase(), role: b.role, phone: b.phone, customerId: b.role === "KLANT" ? b.customerId : null, passwordHash: await hashPassword(b.password ?? randomToken()), mustChangePw: !!b.password }, select: pub });
  let link: string | null = null, mailed = false;
  if (!b.password || invite) { const t = randomToken(); await db.passwordReset.create({ data: { userId: u.id, tokenHash: sha256(t), expiresAt: new Date(Date.now() + 7 * 864e5) } }); link = appUrl(`/wachtwoord?token=${t}&nieuw=1`);
    mailed = await sendSystemMail(u.email, b.role === "KLANT" ? "Uw klantenportaal bij Clean Schoonmaakbedrijf" : "Uw account voor CLEAN CRM PRO", `Beste ${u.name},\n\nEr is een account voor u aangemaakt${b.role === "KLANT" ? " in ons klantenportaal. Daar vindt u uw offertes, contracten, facturen en planning" : ""}.\n\nKies via deze link uw wachtwoord (7 dagen geldig):\n${link}\n\nMet vriendelijke groet,\nClean Schoonmaakbedrijf B.V.`).then(() => true).catch(() => false); }
  return { ...u, link, mailed };
}
route("POST", "/users", "settings.write", async (c) => { const b = await c.body(userBody); const u = await createUser(b, false); await audit(c.user, "AANGEMAAKT", "users", u.id, `Gebruiker aangemaakt: ${u.name} (${u.role})`, undefined, c.ip); return u; }, "Gebruiker uitnodigen");
route("PATCH", "/users/:id", "settings.write", async (c) => {
  const b = await c.body(userBody.partial()); const old = await db.user.findUnique({ where: { id: c.params.id } }); if (!old) throw notFound();
  if (old.role === "BEHEERDER" && ((b.role && b.role !== "BEHEERDER") || b.active === false) && (await db.user.count({ where: { role: "BEHEERDER", active: true } })) < 2) throw bad("Er moet minimaal één actieve beheerder blijven");
  if ((b.role ?? old.role) === "KLANT" && !(b.customerId ?? old.customerId)) throw bad("Kies de bijbehorende klant"); if (b.password) { const p = passwordProblem(b.password); if (p) throw bad(p); }
  const { password, ...d } = b; const u = await db.user.update({ where: { id: old.id }, data: { ...d, email: d.email?.toLowerCase(), ...(password && { passwordHash: await hashPassword(password), mustChangePw: true }) }, select: pub });
  if (password || b.active === false || (b.role && b.role !== old.role)) { await db.session.deleteMany({ where: { userId: u.id, id: { not: c.user.sessionId } } }); await revokeAll(u.id, "account gewijzigd"); } await audit(c.user, "GEWIJZIGD", "users", u.id, `Gebruiker gewijzigd: ${u.name}`, { rol: b.role, actief: b.active }, c.ip); return u;
}, "Gebruiker wijzigen");
route("POST", "/users/:id/reset-2fa", "settings.write", async (c) => { const u = await db.user.update({ where: { id: c.params.id }, data: { totpEnabled: false, totpSecret: null, recoveryCodes: [] } }); await audit(c.user, "2FA", "users", u.id, `Tweestapsverificatie gereset voor ${u.name}`, undefined, c.ip); return { ok: true }; }, "2FA van een gebruiker resetten");
route("DELETE", "/users/:id", "settings.write", async (c) => { if (c.params.id === c.user.id) throw bad("U kunt uw eigen account niet verwijderen"); const u = await db.user.findUnique({ where: { id: c.params.id } }); if (!u) throw notFound(); if (u.role === "BEHEERDER" && (await db.user.count({ where: { role: "BEHEERDER", active: true } })) < 2) throw bad("Er moet minimaal één beheerder blijven"); await db.user.delete({ where: { id: u.id } }); await audit(c.user, "VERWIJDERD", "users", u.id, `Gebruiker verwijderd: ${u.name}`, undefined, c.ip); return { ok: true }; }, "Gebruiker verwijderen");
void COOKIE;
