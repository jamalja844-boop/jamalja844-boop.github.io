import { config } from "./config.js";

export class GoogleError extends Error {
  constructor(message, status, reason) { super(message); this.status = status; this.reason = reason; }
}

async function call(url, token, opts = {}) {
  const r = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(j.error?.message || j.error_description || `Google HTTP ${r.status}`, r.status, j.error?.errors?.[0]?.reason || j.error);
  return j;
}

// Checks that an access token was issued to this app (not to another app) and returns its info.
export async function verifyToken(token) {
  if (!config.googleClientId) throw new GoogleError("Google is niet ingesteld op deze server (GOOGLE_CLIENT_ID ontbreekt).", 400, "not_configured");
  if (typeof token !== "string" || token.length < 10) throw new GoogleError("Ongeldige Google-token.", 400, "bad_token");
  const r = await fetch(`${config.googleOauthBase}/tokeninfo?access_token=${encodeURIComponent(token)}`);
  const info = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError("Google-token is ongeldig of verlopen. Probeer opnieuw.", 401, "invalid_token");
  if (info.aud !== config.googleClientId && info.azp !== config.googleClientId) throw new GoogleError("Deze Google-token hoort niet bij Loopwave.", 401, "wrong_audience");
  return info;
}

export async function userInfo(token) {
  return call(`${config.googleApiBase}/oauth2/v3/userinfo`, token);
}

const yt = p => `${config.googleApiBase}/youtube/v3/${p}`;

// Finds the channel and a reusable live stream named "Loopwave 24/7" (creates it if needed); returns ingest details.
export async function linkChannel(token) {
  const ch = await call(yt("channels?part=snippet&mine=true"), token);
  if (!ch.items?.length) throw new GoogleError("Er is geen YouTube-kanaal gevonden bij dit Google-account.", 400, "no_channel");
  const c = ch.items[0];
  const list = await call(yt("liveStreams?part=id,snippet,cdn&mine=true&maxResults=50"), token);
  let st = (list.items || []).find(x => x.snippet?.title === "Loopwave 24/7");
  if (!st) {
    st = await call(yt("liveStreams?part=id,snippet,cdn,contentDetails"), token, {
      method: "POST",
      body: JSON.stringify({
        snippet: { title: "Loopwave 24/7" },
        cdn: { ingestionType: "rtmp", resolution: "variable", frameRate: "variable" },
        contentDetails: { isReusable: true },
      }),
    });
  }
  const ing = st.cdn?.ingestionInfo;
  if (!ing?.ingestionAddress || !ing?.streamName) throw new GoogleError("YouTube gaf geen streamgegevens terug.", 502, "no_ingest");
  return {
    channelId: c.id,
    title: c.snippet?.title || "YouTube",
    thumb: c.snippet?.thumbnails?.default?.url || "",
    ytStreamId: st.id,
    ingestUrl: ing.ingestionAddress,
    streamKey: ing.streamName,
  };
}

// Creates a broadcast that starts automatically when video arrives, and binds it to the linked stream.
export async function createBroadcast(token, { title, privacy, ytStreamId }) {
  const b = await call(yt("liveBroadcasts?part=id,snippet,status,contentDetails"), token, {
    method: "POST",
    body: JSON.stringify({
      snippet: { title: title.slice(0, 100), scheduledStartTime: new Date(Date.now() + 5000).toISOString() },
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
      contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, monitorStream: { enableMonitorStream: false } },
    }),
  });
  await call(yt(`liveBroadcasts/bind?id=${encodeURIComponent(b.id)}&part=id,contentDetails&streamId=${encodeURIComponent(ytStreamId)}`), token, { method: "POST" });
  return b.id;
}

export function friendly(e) {
  if (e.reason === "wrong_audience" || e.reason === "not_configured") return e.message;
  if (e.reason === "liveStreamingNotEnabled") return "Live streamen staat nog niet aan op je YouTube-kanaal. Verifieer je kanaal in YouTube Studio; daarna kan het tot 24 uur duren.";
  if (e.reason === "insufficientPermissions" || /insufficient/i.test(e.message)) return "Loopwave heeft geen toestemming om je YouTube-kanaal te beheren. Koppel opnieuw en geef toestemming.";
  if (e.reason === "invalid_token" || e.status === 401) return "Je Google-sessie is verlopen. Probeer het opnieuw.";
  return e.message;
}
