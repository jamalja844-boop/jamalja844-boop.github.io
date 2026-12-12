import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { db, now } from "./db.js";
import { decrypt } from "./security.js";
import { mediaPath } from "./media.js";

// Ingest addresses for platforms with one fixed server. Others need the server URL from the platform's dashboard.
export const PLATFORMS = {
  YouTube:       { fixed: "rtmp://a.rtmp.youtube.com/live2" },
  Twitch:        { fixed: "rtmp://live.twitch.tv/app" },
  Facebook:      { fixed: "rtmps://live-api-s.facebook.com:443/rtmp" },
  Kick:          { fixed: null },
  TikTok:        { fixed: null },
  Rumble:        { fixed: null },
  X:             { fixed: null },
  "Eigen RTMP":  { fixed: null },
};

export function targetUrl(server, key) {
  const base = String(server || "").replace(/\/+$/, "");
  return key ? `${base}/${key}` : base;
}

const running = new Map(); // streamId -> { proc, timer, fails, log, stopping }

function playlistFiles(stream) {
  const rows = db.prepare(`
    SELECT v.id FROM playlist_items i JOIN videos v ON v.id = i.video_id
    WHERE i.playlist_id = ? AND v.status = 'ready' ORDER BY i.pos`).all(stream.playlist_id || "");
  return rows.map(r => mediaPath(r.id)).filter(f => fs.existsSync(f));
}

function platformNames(stream) {
  return db.prepare("SELECT platform FROM destinations WHERE stream_id = ?").all(stream.id).map(d => d.platform);
}

function outputs(stream) {
  const urls = [];
  for (const d of db.prepare("SELECT * FROM destinations WHERE stream_id = ?").all(stream.id)) {
    if (d.platform === "YouTube" && !d.stream_key_enc) {
      const link = db.prepare("SELECT * FROM youtube_links WHERE user_id = ?").get(stream.user_id);
      if (link) urls.push(targetUrl(link.ingest_url, decrypt(link.stream_key_enc)));
      continue;
    }
    const server = d.server_url || PLATFORMS[d.platform]?.fixed;
    if (server) urls.push(targetUrl(server, d.stream_key_enc ? decrypt(d.stream_key_enc) : ""));
  }
  return urls;
}

export function buildArgs(stream, listFile, urls, loop) {
  const args = ["-hide_banner", "-loglevel", "warning", "-nostdin", "-re"];
  if (loop) args.push("-stream_loop", "-1");
  args.push("-f", "concat", "-safe", "0", "-i", listFile, "-map", "0:v:0", "-map", "0:a:0");
  if (stream.quality === "720p") {
    args.push("-vf", "scale=1280:720", "-c:v", "libx264", "-preset", "veryfast", "-b:v", "2500k", "-maxrate", "2500k",
      "-bufsize", "5000k", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0", "-pix_fmt", "yuv420p", "-c:a", "copy");
  } else {
    args.push("-c", "copy");
  }
  if (urls.length === 1) args.push("-f", "flv", "-flvflags", "no_duration_filesize", urls[0]);
  // The tee muxer keeps the MP4 codec tags, which FLV rejects; set the FLV ones (H.264 = 7, AAC = 10).
  else args.push("-tag:v", "7", "-tag:a", "10", "-f", "tee", urls.map(u => `[f=flv:onfail=ignore:flvflags=no_duration_filesize]${u.replace(/([|\[\]])/g, "\\$1")}`).join("|"));
  return args;
}

function setRow(streamId, fields) {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE streams SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map(k => fields[k]), streamId);
}

function launch(streamId) {
  const st = running.get(streamId);
  if (!st || st.stopping) return;
  const stream = db.prepare("SELECT * FROM streams WHERE id = ?").get(streamId);
  if (!stream || stream.status !== "live") { running.delete(streamId); return; }
  const pl = db.prepare("SELECT * FROM playlists WHERE id = ?").get(stream.playlist_id || "");
  const files = playlistFiles(stream);
  const urls = outputs(stream);
  if (!files.length || !urls.length) {
    setRow(streamId, { last_error: !files.length ? "De playlist heeft geen video's die klaar zijn." : "Er is geen platform om naar te streamen." });
    return retry(streamId);
  }
  const listFile = path.join(config.tmpDir, `${streamId}.txt`);
  fs.writeFileSync(listFile, files.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const proc = spawn(config.ffmpeg, buildArgs(stream, listFile, urls, pl ? !!pl.loop : true), { stdio: ["ignore", "ignore", "pipe"] });
  st.proc = proc;
  st.log = "";
  st.startedAt = now();
  setRow(streamId, { segment_started_at: st.startedAt });
  proc.stderr.on("data", d => {
    st.log = (st.log + d).slice(-4000);
    // With several platforms, one that drops is skipped by ffmpeg. Reconnect it, at most once a minute.
    const m = String(d).match(/Slave muxer #(\d+) failed/);
    if (m && !st.reconnectTimer) {
      const name = urls.length > 1 ? platformNames(stream)[Number(m[1])] || "een platform" : "het platform";
      setRow(streamId, { last_error: `Verbinding met ${name} verbroken. Over een minuut opnieuw verbinden…` });
      const wait = Math.max(0, 60_000 - (now() - st.startedAt));
      st.reconnectTimer = setTimeout(() => { st.reconnectTimer = null; if (st.proc === proc && !st.stopping) { st.reconnecting = true; proc.kill("SIGTERM"); } }, wait);
    }
  });
  proc.on("error", e => { st.log += String(e); });
  proc.on("close", code => {
    st.proc = null;
    if (st.stopping) return;
    const ranFor = now() - st.startedAt;
    const s = db.prepare("SELECT status FROM streams WHERE id = ?").get(streamId);
    if (!s || s.status !== "live") { running.delete(streamId); return; }
    if (st.reconnecting) { // planned restart to reconnect a dropped platform
      st.reconnecting = false;
      setRow(streamId, { last_error: "Opnieuw verbinden met alle platforms…" });
      return launch(streamId);
    }
    if (!pl?.loop && code === 0) { // playlist finished without loop: stop cleanly
      stopStream(streamId, "De playlist is afgelopen.");
      return;
    }
    const lastLine = st.log.trim().split("\n").filter(Boolean).pop() || `ffmpeg stopte (code ${code})`;
    setRow(streamId, { last_error: `Verbinding verbroken, opnieuw proberen… (${lastLine.slice(0, 200)})` });
    if (ranFor > 60_000) st.fails = 0;
    retry(streamId);
  });
  // Clear the error once the stream has run smoothly for a while.
  setTimeout(() => { if (st.proc === proc && !st.stopping) { st.fails = 0; setRow(streamId, { last_error: null }); } }, 30_000);
}

function retry(streamId) {
  const st = running.get(streamId);
  if (!st || st.stopping) return;
  st.fails = (st.fails || 0) + 1;
  const delay = Math.min(60_000, 2000 * 2 ** Math.min(st.fails - 1, 5));
  st.timer = setTimeout(() => launch(streamId), delay);
}

export function startStream(streamId) {
  if (running.has(streamId)) return;
  running.set(streamId, { proc: null, timer: null, fails: 0, log: "", stopping: false });
  launch(streamId);
}

function kill(st) {
  if (st.timer) clearTimeout(st.timer);
  if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
  st.stopping = true;
  if (st.proc) {
    const p = st.proc;
    p.kill("SIGTERM");
    setTimeout(() => { if (p.exitCode === null) p.kill("SIGKILL"); }, 5000);
  }
}

export function stopStream(streamId, reason = null) {
  const st = running.get(streamId);
  if (st) kill(st);
  running.delete(streamId);
  const s = db.prepare("SELECT * FROM streams WHERE id = ?").get(streamId);
  if (s && s.status === "live") {
    setRow(streamId, { status: "offline", total_live_ms: s.total_live_ms + (now() - (s.started_at || now())), started_at: null, segment_started_at: null, last_error: reason, yt_broadcast_id: null });
  }
}

// Restart ffmpeg so a changed playlist or destination takes effect (a gap of a few seconds).
export function restartStream(streamId) {
  const st = running.get(streamId);
  if (!st) return;
  kill(st);
  running.delete(streamId);
  setTimeout(() => startStream(streamId), 1500);
}

export function restartStreamsUsingPlaylist(playlistId) {
  for (const s of db.prepare("SELECT id FROM streams WHERE playlist_id = ? AND status = 'live'").all(playlistId)) restartStream(s.id);
}

export function isRunning(streamId) { return !!running.get(streamId)?.proc; }

// After a server restart, continue every stream that was live.
export function resumeAll() {
  for (const s of db.prepare("SELECT id FROM streams WHERE status = 'live'").all()) startStream(s.id);
}

export function shutdown() {
  for (const st of running.values()) kill(st);
}
