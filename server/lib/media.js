import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { db } from "./db.js";

export const mediaPath = videoId => path.join(config.mediaDir, `${videoId}.mp4`);

function run(cmd, args) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", d => (out += d));
    p.stderr.on("data", d => { err += d; if (err.length > 20000) err = err.slice(-10000); });
    p.on("error", e => resolve({ code: -1, out, err: String(e) }));
    p.on("close", code => resolve({ code, out, err }));
  });
}

export async function probe(file) {
  const r = await run(config.ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", file]);
  if (r.code !== 0) throw new Error("Dit bestand kan niet als video worden gelezen.");
  const j = JSON.parse(r.out || "{}");
  const types = (j.streams || []).map(s => s.codec_type);
  if (!types.includes("video")) throw new Error("Dit bestand bevat geen beeld.");
  return { duration: Number(j.format?.duration) || 0, hasAudio: types.includes("audio") };
}

// Converts any upload to the same format (1080p30 H.264 + AAC stereo), so playlists can be streamed without re-encoding.
async function normalize(src, dst) {
  const info = await probe(src);
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", src];
  if (!info.hasAudio) args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
  args.push(
    "-map", "0:v:0", "-map", info.hasAudio ? "0:a:0" : "1:a:0",
    "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p,setsar=1",
    "-c:v", "libx264", "-preset", config.normalizePreset, "-profile:v", "high", "-level", "4.1",
    "-b:v", "4500k", "-maxrate", "4500k", "-bufsize", "9000k", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0",
    "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
    "-movflags", "+faststart",
  );
  if (!info.hasAudio) args.push("-shortest");
  args.push(dst);
  const r = await run(config.ffmpeg, args);
  if (r.code !== 0) throw new Error("Omzetten van de video is mislukt: " + r.err.trim().split("\n").pop());
  return (await probe(dst)).duration;
}

// One conversion at a time, so uploads never slow down live streams too much.
const queue = [];
let busy = false;
export function enqueue(videoId, srcFile) { queue.push({ videoId, srcFile }); pump(); }

async function pump() {
  if (busy) return;
  const job = queue.shift();
  if (!job) return;
  busy = true;
  const dst = mediaPath(job.videoId);
  const tmp = dst + ".part.mp4";
  try {
    const duration = await normalize(job.srcFile, tmp);
    fs.renameSync(tmp, dst);
    db.prepare("UPDATE videos SET status='ready', duration=?, size=?, error=NULL WHERE id=?").run(duration, fs.statSync(dst).size, job.videoId);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    db.prepare("UPDATE videos SET status='failed', error=? WHERE id=?").run(String(e.message).slice(0, 300), job.videoId);
  } finally {
    fs.rmSync(job.srcFile, { force: true });
    busy = false;
    pump();
  }
}

// After a restart, videos that were still converting have lost their source file.
export function recoverInterrupted() {
  db.prepare("UPDATE videos SET status='failed', error='De server is herstart tijdens het omzetten. Upload de video opnieuw.' WHERE status='processing'").run();
}
