import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

const env = process.env;
const dataDir = path.resolve(env.DATA_DIR || "./data");
fs.mkdirSync(dataDir, { recursive: true });

// Key used to encrypt stream keys at rest. Taken from SECRET_KEY, or generated once and kept in the data folder.
function secret() {
  if (env.SECRET_KEY) return crypto.createHash("sha256").update(env.SECRET_KEY).digest();
  const f = path.join(dataDir, "secret.key");
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  return Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex");
}

export const PLANS = {
  starter: { name: "Starter", price: 19, streams: 1, destinations: 1, storageGb: 50, qualities: ["720p"] },
  creator: { name: "Creator", price: 39, streams: 2, destinations: 5, storageGb: 200, qualities: ["720p", "1080p"] },
  studio:  { name: "Studio",  price: 89, streams: 5, destinations: 10, storageGb: 1000, qualities: ["720p", "1080p"] },
};

export const config = {
  port: Number(env.PORT || 8080),
  dataDir,
  mediaDir: path.join(dataDir, "media"),
  tmpDir: path.join(dataDir, "tmp"),
  secret: secret(),
  googleClientId: env.GOOGLE_CLIENT_ID || "",
  googleApiBase: env.GOOGLE_API_BASE || "https://www.googleapis.com",
  googleOauthBase: env.GOOGLE_OAUTH_BASE || "https://oauth2.googleapis.com",
  allowedOrigins: (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean),
  // Until payments are connected, users may switch plans themselves. Set to "false" to block that.
  allowPlanSwitch: env.ALLOW_PLAN_SWITCH !== "false",
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 4096),
  ffmpeg: env.FFMPEG_PATH || "ffmpeg",
  ffprobe: env.FFPROBE_PATH || "ffprobe",
  normalizePreset: env.NORMALIZE_PRESET || "veryfast",
  secureCookies: env.SECURE_COOKIES ? env.SECURE_COOKIES === "true" : env.NODE_ENV === "production",
};
fs.mkdirSync(config.mediaDir, { recursive: true });
fs.mkdirSync(config.tmpDir, { recursive: true });
