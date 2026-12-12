import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, PLANS } from "./lib/config.js";
import { db, id, now, tx } from "./lib/db.js";
import { hashPassword, verifyPassword, encrypt, sha256, newToken, keyHint, rateLimited } from "./lib/security.js";
import * as google from "./lib/google.js";
import { probe, enqueue, mediaPath, recoverInterrupted } from "./lib/media.js";
import { PLATFORMS, startStream, stopStream, restartStream, restartStreamsUsingPlaylist, resumeAll, shutdown, isRunning } from "./lib/streamer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "200kb" }));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});

/* ---------- helpers ---------- */
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SESSION_DAYS = 30;

function setSession(res, userId) {
  const token = newToken();
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)").run(sha256(token), userId, now() + SESSION_DAYS * 864e5);
  res.cookie("lw_sid", token, { httpOnly: true, sameSite: "lax", secure: config.secureCookies, maxAge: SESSION_DAYS * 864e5, path: "/" });
}

function readCookie(req, name) {
  const m = (req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}

// Blocks state-changing requests from other websites.
app.use("/api", (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const host = new URL(origin).host;
    if (host === req.headers.host || config.allowedOrigins.includes(origin)) return next();
  } catch {}
  res.status(403).json({ error: "Verzoek van een andere website geweigerd." });
});

function auth(req, res, next) {
  const token = readCookie(req, "lw_sid");
  if (token) {
    const row = db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?").get(sha256(token), now());
    if (row) { req.user = row; return next(); }
  }
  res.status(401).json({ error: "Je bent niet ingelogd." });
}

const publicUser = u => ({ id: u.id, email: u.email, name: u.name, picture: u.picture || "", plan: u.plan, google: !!u.google_sub, hasPassword: !!u.pass_hash });

/* ---------- config & auth ---------- */
app.get("/api/config", (req, res) => {
  res.json({ googleClientId: config.googleClientId, plans: PLANS, platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, v]) => [k, { needsServer: !v.fixed }])), allowPlanSwitch: config.allowPlanSwitch, maxUploadMb: config.maxUploadMb });
});

app.post("/api/register", wrap(async (req, res) => {
  if (rateLimited("reg:" + req.ip, 20)) bad("Te veel pogingen. Probeer het later opnieuw.", 429);
  const name = str(req.body.name, 80), email = str(req.body.email, 200).toLowerCase(), password = typeof req.body.password === "string" ? req.body.password : "";
  if (!name) bad("Vul je naam in.");
  if (!/^\S+@\S+\.\S+$/.test(email)) bad("Vul een geldig e-mailadres in.");
  if (password.length < 8) bad("Je wachtwoord moet minstens 8 tekens hebben.");
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) bad("Er bestaat al een account met dit e-mailadres. Log in.");
  const uid = id();
  db.prepare("INSERT INTO users (id, email, name, pass_hash, created_at) VALUES (?,?,?,?,?)").run(uid, email, name, await hashPassword(password), now());
  setSession(res, uid);
  res.json({ user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(uid)) });
}));

app.post("/api/login", wrap(async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase(), password = typeof req.body.password === "string" ? req.body.password : "";
  if (rateLimited("login:" + req.ip) || rateLimited("login:" + email)) bad("Te veel inlogpogingen. Wacht een kwartier en probeer het opnieuw.", 429);
  const u = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (u && !u.pass_hash && u.google_sub) bad('Dit account gebruikt Google. Klik op "Doorgaan met Google".');
  if (!u || !(await verifyPassword(password, u.pass_hash))) bad("E-mailadres of wachtwoord klopt niet.", 401);
  setSession(res, u.id);
  res.json({ user: publicUser(u) });
}));

app.post("/api/google", wrap(async (req, res) => {
  const token = req.body.accessToken;
  try {
    await google.verifyToken(token);
    const info = await google.userInfo(token);
    if (!info.email || info.email_verified === false) bad("Je Google-account heeft geen bevestigd e-mailadres.");
    const email = info.email.toLowerCase();
    let u = db.prepare("SELECT * FROM users WHERE google_sub = ?").get(info.sub) || db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (u) {
      db.prepare("UPDATE users SET google_sub = ?, picture = COALESCE(?, picture) WHERE id = ?").run(info.sub, info.picture || null, u.id);
    } else {
      const uid = id();
      db.prepare("INSERT INTO users (id, email, name, google_sub, picture, created_at) VALUES (?,?,?,?,?,?)").run(uid, email, info.name || email.split("@")[0], info.sub, info.picture || null, now());
      u = { id: uid };
    }
    setSession(res, u.id);
    res.json({ user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(u.id)) });
  } catch (e) {
    if (e instanceof google.GoogleError) bad(google.friendly(e), e.status === 401 ? 401 : 400);
    throw e;
  }
}));

app.post("/api/logout", (req, res) => {
  const token = readCookie(req, "lw_sid");
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  res.clearCookie("lw_sid", { path: "/" });
  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => res.json({ user: publicUser(req.user) }));

app.post("/api/me/plan", auth, (req, res) => {
  if (!config.allowPlanSwitch) bad("Pakket wijzigen kan nog niet zelf. Neem contact op.", 403);
  const plan = str(req.body.plan, 20);
  if (!PLANS[plan]) bad("Onbekend pakket.");
  const live = db.prepare("SELECT COUNT(*) n FROM streams WHERE user_id = ? AND status = 'live'").get(req.user.id).n;
  if (live > PLANS[plan].streams) bad(`Je hebt ${live} streams live. Stop er eerst een paar voordat je overstapt naar ${PLANS[plan].name}.`);
  db.prepare("UPDATE users SET plan = ? WHERE id = ?").run(plan, req.user.id);
  res.json({ ok: true });
});

/* ---------- state ---------- */
function state(user) {
  const videos = db.prepare("SELECT id, name, size, duration, status, error, created_at FROM videos WHERE user_id = ? ORDER BY created_at").all(user.id);
  const playlists = db.prepare("SELECT id, name, loop FROM playlists WHERE user_id = ? ORDER BY created_at").all(user.id).map(p => ({
    ...p, loop: !!p.loop,
    videoIds: db.prepare("SELECT video_id FROM playlist_items WHERE playlist_id = ? ORDER BY pos").all(p.id).map(r => r.video_id),
  }));
  const streams = db.prepare("SELECT * FROM streams WHERE user_id = ? ORDER BY created_at").all(user.id).map(s => ({
    id: s.id, name: s.name, playlistId: s.playlist_id, quality: s.quality, ytPrivacy: s.yt_privacy, status: s.status,
    startedAt: s.started_at, segmentStartedAt: s.segment_started_at, totalLiveMs: s.total_live_ms, lastError: s.last_error,
    running: isRunning(s.id),
    destinations: db.prepare("SELECT platform, server_url, key_hint, stream_key_enc IS NULL AS linked FROM destinations WHERE stream_id = ?").all(s.id)
      .map(d => ({ platform: d.platform, serverUrl: d.server_url || "", keyHint: d.key_hint || "", linked: d.platform === "YouTube" && !!d.linked })),
  }));
  const yt = db.prepare("SELECT channel_id, title, thumb, linked_at FROM youtube_links WHERE user_id = ?").get(user.id);
  const used = videos.reduce((a, v) => a + v.size, 0);
  return { user: publicUser(user), videos, playlists, streams, youtube: yt ? { channelId: yt.channel_id, title: yt.title, thumb: yt.thumb } : null, storageUsed: used, now: now() };
}
app.get("/api/state", auth, (req, res) => res.json(state(req.user)));

/* ---------- videos ---------- */
const upload = multer({ dest: config.tmpDir, limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } });
app.post("/api/videos", auth, upload.single("file"), wrap(async (req, res) => {
  const f = req.file;
  if (!f) bad("Er is geen bestand ontvangen.");
  try {
    const plan = PLANS[req.user.plan];
    const used = db.prepare("SELECT COALESCE(SUM(size),0) s FROM videos WHERE user_id = ?").get(req.user.id).s;
    if (used + f.size > plan.storageGb * 1e9) bad(`Je bibliotheek is vol (${plan.storageGb} GB met je ${plan.name}-pakket). Verwijder video's of upgrade.`);
    await probe(f.path);
  } catch (e) { fs.rmSync(f.path, { force: true }); throw e instanceof HttpError ? e : new HttpError(400, e.message); }
  const vid = id();
  const name = (Buffer.from(f.originalname, "latin1").toString("utf8") || "video").replace(/\.[^.]+$/, "").slice(0, 120);
  db.prepare("INSERT INTO videos (id, user_id, name, size, status, created_at) VALUES (?,?,?,?, 'processing', ?)").run(vid, req.user.id, name, f.size, now());
  enqueue(vid, f.path);
  res.json({ id: vid });
}));

app.patch("/api/videos/:id", auth, (req, res) => {
  const name = str(req.body.name, 120);
  if (!name) bad("Geef de video een naam.");
  const r = db.prepare("UPDATE videos SET name = ? WHERE id = ? AND user_id = ?").run(name, req.params.id, req.user.id);
  if (!r.changes) bad("Video niet gevonden.", 404);
  res.json({ ok: true });
});

app.delete("/api/videos/:id", auth, (req, res) => {
  const v = db.prepare("SELECT * FROM videos WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!v) bad("Video niet gevonden.", 404);
  const pls = db.prepare("SELECT DISTINCT playlist_id FROM playlist_items WHERE video_id = ?").all(v.id).map(r => r.playlist_id);
  db.prepare("DELETE FROM videos WHERE id = ?").run(v.id);
  pls.forEach(restartStreamsUsingPlaylist);
  setTimeout(() => fs.rmSync(mediaPath(v.id), { force: true }), 3000); // after ffmpeg has let go of it
  res.json({ ok: true });
});

/* ---------- playlists ---------- */
function ownVideoIds(user, ids) {
  if (!Array.isArray(ids)) return [];
  const own = new Set(db.prepare("SELECT id FROM videos WHERE user_id = ?").all(user.id).map(r => r.id));
  return ids.filter(x => own.has(x)).slice(0, 1000);
}
function setItems(playlistId, ids) {
  db.prepare("DELETE FROM playlist_items WHERE playlist_id = ?").run(playlistId);
  const ins = db.prepare("INSERT INTO playlist_items (playlist_id, video_id, pos) VALUES (?,?,?)");
  ids.forEach((v, i) => ins.run(playlistId, v, i));
}

app.post("/api/playlists", auth, (req, res) => {
  const name = str(req.body.name, 80);
  if (!name) bad("Geef je playlist een naam.");
  const pid = id();
  tx(() => {
    db.prepare("INSERT INTO playlists (id, user_id, name, loop, created_at) VALUES (?,?,?,1,?)").run(pid, req.user.id, name, now());
    setItems(pid, ownVideoIds(req.user, req.body.videoIds));
  });
  res.json({ id: pid });
});

app.patch("/api/playlists/:id", auth, (req, res) => {
  const p = db.prepare("SELECT * FROM playlists WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!p) bad("Playlist niet gevonden.", 404);
  tx(() => {
    if (req.body.name !== undefined) { const n = str(req.body.name, 80); if (!n) bad("Geef je playlist een naam."); db.prepare("UPDATE playlists SET name = ? WHERE id = ?").run(n, p.id); }
    if (req.body.loop !== undefined) db.prepare("UPDATE playlists SET loop = ? WHERE id = ?").run(req.body.loop ? 1 : 0, p.id);
    if (req.body.videoIds !== undefined) setItems(p.id, ownVideoIds(req.user, req.body.videoIds));
  });
  if (req.body.loop !== undefined || req.body.videoIds !== undefined) restartStreamsUsingPlaylist(p.id);
  res.json({ ok: true });
});

app.delete("/api/playlists/:id", auth, (req, res) => {
  const p = db.prepare("SELECT * FROM playlists WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!p) bad("Playlist niet gevonden.", 404);
  if (db.prepare("SELECT 1 FROM streams WHERE playlist_id = ? AND status = 'live'").get(p.id)) bad("Deze playlist is live. Stop eerst de stream.");
  db.prepare("DELETE FROM playlists WHERE id = ?").run(p.id);
  res.json({ ok: true });
});

/* ---------- streams ---------- */
function validateStream(user, body, existing) {
  const plan = PLANS[user.plan];
  const name = str(body.name, 100) || existing?.name;
  if (!name) bad("Geef je stream een naam.");
  const playlistId = body.playlistId === undefined ? existing?.playlist_id : str(body.playlistId, 40) || null;
  if (playlistId && !db.prepare("SELECT 1 FROM playlists WHERE id = ? AND user_id = ?").get(playlistId, user.id)) bad("Playlist niet gevonden.");
  const quality = body.quality === undefined ? existing?.quality || plan.qualities[0] : str(body.quality, 10);
  if (!plan.qualities.includes(quality)) bad(`Je ${plan.name}-pakket ondersteunt ${plan.qualities.join(" en ")}.`);
  const ytPrivacy = body.ytPrivacy === undefined ? existing?.yt_privacy || "public" : str(body.ytPrivacy, 10);
  if (!["public", "unlisted", "private"].includes(ytPrivacy)) bad("Ongeldige zichtbaarheid.");
  let dests = null;
  if (body.destinations !== undefined) {
    if (!Array.isArray(body.destinations)) bad("Ongeldige platforms.");
    if (body.destinations.length > plan.destinations) bad(`Je ${plan.name}-pakket staat ${plan.destinations} platform(s) per stream toe.`);
    const seen = new Set();
    const old = existing ? db.prepare("SELECT * FROM destinations WHERE stream_id = ?").all(existing.id) : [];
    dests = body.destinations.map(d => {
      const platform = str(d.platform, 30);
      if (!PLATFORMS[platform]) bad("Onbekend platform: " + platform);
      if (seen.has(platform)) bad(platform + " staat er dubbel in.");
      seen.add(platform);
      const prev = old.find(o => o.platform === platform);
      if (platform === "YouTube" && d.linked) {
        if (!db.prepare("SELECT 1 FROM youtube_links WHERE user_id = ?").get(user.id)) bad("Koppel eerst je YouTube-kanaal met Google.");
        return { platform, server_url: null, stream_key_enc: null, key_hint: null };
      }
      let server = PLATFORMS[platform].fixed ? null : str(d.serverUrl, 500) || prev?.server_url || "";
      if (!PLATFORMS[platform].fixed && !/^rtmps?:\/\/[^\s]+$/i.test(server)) bad(`Vul voor ${platform} het server-adres in (begint met rtmp:// of rtmps://).`);
      const key = str(d.key, 500);
      if (!key && !prev?.stream_key_enc && platform !== "Eigen RTMP") bad(`Vul een stream key in voor ${platform}.`);
      if (key && /\s/.test(key)) bad(`De stream key voor ${platform} bevat spaties.`);
      return { platform, server_url: server || null, stream_key_enc: key ? encrypt(key) : prev?.stream_key_enc || null, key_hint: key ? keyHint(key) : prev?.key_hint || null };
    });
  }
  return { name, playlistId, quality, ytPrivacy, dests };
}

function saveDests(streamId, dests) {
  db.prepare("DELETE FROM destinations WHERE stream_id = ?").run(streamId);
  const ins = db.prepare("INSERT INTO destinations (id, stream_id, platform, server_url, stream_key_enc, key_hint) VALUES (?,?,?,?,?,?)");
  for (const d of dests) ins.run(id(), streamId, d.platform, d.server_url, d.stream_key_enc, d.key_hint);
}

app.post("/api/streams", auth, (req, res) => {
  const v = validateStream(req.user, { destinations: [], ...req.body });
  const sid = id();
  tx(() => {
    db.prepare("INSERT INTO streams (id, user_id, name, playlist_id, quality, yt_privacy, created_at) VALUES (?,?,?,?,?,?,?)").run(sid, req.user.id, v.name, v.playlistId, v.quality, v.ytPrivacy, now());
    saveDests(sid, v.dests);
  });
  res.json({ id: sid });
});

app.patch("/api/streams/:id", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM streams WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!s) bad("Stream niet gevonden.", 404);
  const v = validateStream(req.user, req.body, s);
  if (s.status === "live" && v.dests && v.dests.some(d => d.platform === "YouTube" && !d.stream_key_enc) && !db.prepare("SELECT 1 FROM destinations WHERE stream_id = ? AND platform = 'YouTube' AND stream_key_enc IS NULL").get(s.id))
    bad("Stop de stream om je gekoppelde YouTube-kanaal toe te voegen.");
  tx(() => {
    db.prepare("UPDATE streams SET name = ?, playlist_id = ?, quality = ?, yt_privacy = ? WHERE id = ?").run(v.name, v.playlistId, v.quality, v.ytPrivacy, s.id);
    if (v.dests) saveDests(s.id, v.dests);
  });
  if (s.status === "live") restartStream(s.id);
  res.json({ ok: true });
});

app.delete("/api/streams/:id", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM streams WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!s) bad("Stream niet gevonden.", 404);
  stopStream(s.id);
  db.prepare("DELETE FROM streams WHERE id = ?").run(s.id);
  res.json({ ok: true });
});

app.post("/api/streams/:id/start", auth, wrap(async (req, res) => {
  const s = db.prepare("SELECT * FROM streams WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!s) bad("Stream niet gevonden.", 404);
  if (s.status === "live") return res.json({ ok: true });
  const plan = PLANS[req.user.plan];
  const live = db.prepare("SELECT COUNT(*) n FROM streams WHERE user_id = ? AND status = 'live'").get(req.user.id).n;
  if (live >= plan.streams) bad(`Met je ${plan.name}-pakket kun je ${plan.streams} stream(s) tegelijk live hebben.`);
  const ready = db.prepare("SELECT COUNT(*) n FROM playlist_items i JOIN videos v ON v.id = i.video_id WHERE i.playlist_id = ? AND v.status = 'ready'").get(s.playlist_id || "").n;
  if (!ready) bad("Kies een playlist met minstens één video die klaar is.");
  const dests = db.prepare("SELECT * FROM destinations WHERE stream_id = ?").all(s.id);
  if (!dests.length) bad("Voeg minstens één platform toe.");
  let broadcastId = null;
  if (dests.some(d => d.platform === "YouTube" && !d.stream_key_enc)) {
    const link = db.prepare("SELECT * FROM youtube_links WHERE user_id = ?").get(req.user.id);
    if (!link) bad("Koppel eerst je YouTube-kanaal met Google.");
    if (!req.body.youtubeToken) return res.status(428).json({ error: "Bevestig met Google om live te gaan op YouTube.", needYoutubeToken: true });
    try {
      await google.verifyToken(req.body.youtubeToken);
      broadcastId = await google.createBroadcast(req.body.youtubeToken, { title: s.name, privacy: s.yt_privacy, ytStreamId: link.yt_stream_id });
    } catch (e) {
      if (e instanceof google.GoogleError) bad(google.friendly(e));
      throw e;
    }
  }
  const t = now();
  db.prepare("UPDATE streams SET status = 'live', started_at = ?, segment_started_at = ?, last_error = NULL, yt_broadcast_id = ? WHERE id = ?").run(t, t, broadcastId, s.id);
  startStream(s.id);
  res.json({ ok: true, broadcastId });
}));

app.post("/api/streams/:id/stop", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM streams WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!s) bad("Stream niet gevonden.", 404);
  stopStream(s.id);
  res.json({ ok: true });
});

/* ---------- YouTube ---------- */
app.post("/api/youtube/link", auth, wrap(async (req, res) => {
  try {
    await google.verifyToken(req.body.accessToken);
    const l = await google.linkChannel(req.body.accessToken);
    db.prepare(`INSERT INTO youtube_links (user_id, channel_id, title, thumb, yt_stream_id, ingest_url, stream_key_enc, linked_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET channel_id=excluded.channel_id, title=excluded.title, thumb=excluded.thumb, yt_stream_id=excluded.yt_stream_id, ingest_url=excluded.ingest_url, stream_key_enc=excluded.stream_key_enc, linked_at=excluded.linked_at`)
      .run(req.user.id, l.channelId, l.title, l.thumb, l.ytStreamId, l.ingestUrl, encrypt(l.streamKey), now());
    res.json({ youtube: { channelId: l.channelId, title: l.title, thumb: l.thumb } });
  } catch (e) {
    if (e instanceof google.GoogleError) bad(google.friendly(e));
    throw e;
  }
}));

app.delete("/api/youtube/link", auth, (req, res) => {
  const live = db.prepare(`SELECT 1 FROM streams s JOIN destinations d ON d.stream_id = s.id
    WHERE s.user_id = ? AND s.status = 'live' AND d.platform = 'YouTube' AND d.stream_key_enc IS NULL`).get(req.user.id);
  if (live) bad("Er draait een stream naar je gekoppelde YouTube-kanaal. Stop die eerst.");
  tx(() => {
    db.prepare("DELETE FROM destinations WHERE platform = 'YouTube' AND stream_key_enc IS NULL AND stream_id IN (SELECT id FROM streams WHERE user_id = ?)").run(req.user.id);
    db.prepare("DELETE FROM youtube_links WHERE user_id = ?").run(req.user.id);
  });
  res.json({ ok: true });
});

/* ---------- static site ---------- */
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"], maxAge: "10m" }));
app.use("/api", (req, res) => res.status(404).json({ error: "Niet gevonden." }));

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === "LIMIT_FILE_SIZE" ? `Dit bestand is te groot (maximaal ${config.maxUploadMb} MB).` : "Uploaden is mislukt.";
    return res.status(400).json({ error: msg });
  }
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Ongeldig verzoek." });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Er ging iets mis op de server." });
});

/* ---------- start ---------- */
db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
recoverInterrupted();
const server = app.listen(config.port, () => {
  console.log(`Loopwave draait op http://localhost:${config.port}`);
  resumeAll();
});
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { shutdown(); server.close(); setTimeout(() => process.exit(0), 500); });
