"""Officiële YouTube-koppelingen: Data API v3 (onderzoek, upload), OAuth 2.0 en YouTube Analytics API v2."""
from __future__ import annotations

import json
import time
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlencode

from ..config import get_settings
from .base import (
    ProviderError,
    ProviderNotConfigured,
    http_client,
    raise_for_status,
    wrap_transport_errors,
)
from .credentials import get_secret

DATA_API = "https://www.googleapis.com/youtube/v3"
UPLOAD_API = "https://www.googleapis.com/upload/youtube/v3/videos"
ANALYTICS_API = "https://youtubeanalytics.googleapis.com/v2/reports"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
]
PRIVACY = ("private", "unlisted", "public")


def data_api_available() -> bool:
    return bool(get_secret("youtube_api_key"))


def oauth_available() -> bool:
    return bool(get_secret("google_client_id") and get_secret("google_client_secret"))


def _key_params() -> dict:
    key = get_secret("youtube_api_key")
    if not key:
        raise ProviderNotConfigured("YOUTUBE_API_KEY is niet ingesteld (YouTube Data API v3)")
    return {"key": key}


@wrap_transport_errors("youtube")
def search_videos(query: str, language: str, max_results: int = 10, order: str = "viewCount",
                  published_after_days: int = 365) -> list[dict]:
    after = (date.today() - timedelta(days=published_after_days)).isoformat() + "T00:00:00Z"
    params = {**_key_params(), "part": "snippet", "q": query, "type": "video", "maxResults": max_results,
              "order": order, "relevanceLanguage": language, "publishedAfter": after}
    with http_client(30) as c:
        r = c.get(f"{DATA_API}/search", params=params)
    raise_for_status(r, "youtube")
    ids = [i["id"]["videoId"] for i in r.json().get("items", []) if i.get("id", {}).get("videoId")]
    return video_details(ids) if ids else []


@wrap_transport_errors("youtube")
def video_details(ids: list[str]) -> list[dict]:
    with http_client(30) as c:
        r = c.get(f"{DATA_API}/videos", params={**_key_params(), "part": "snippet,statistics,contentDetails",
                                                 "id": ",".join(ids[:50])})
    raise_for_status(r, "youtube")
    out = []
    for v in r.json().get("items", []):
        s, st = v["snippet"], v.get("statistics", {})
        out.append({"id": v["id"], "title": s["title"], "channel": s["channelTitle"], "channel_id": s["channelId"],
                    "published_at": s["publishedAt"], "tags": s.get("tags", [])[:15],
                    "duration": v.get("contentDetails", {}).get("duration"),
                    "views": int(st.get("viewCount", 0)), "likes": int(st.get("likeCount", 0)),
                    "comments": int(st.get("commentCount", 0))})
    return out


@wrap_transport_errors("youtube")
def channel_stats(channel_id: str, token: dict | None = None) -> dict:
    params = {"part": "snippet,statistics", "id": channel_id}
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token['access_token']}"
    else:
        params.update(_key_params())
    with http_client(30) as c:
        r = c.get(f"{DATA_API}/channels", params=params, headers=headers)
    raise_for_status(r, "youtube")
    items = r.json().get("items", [])
    if not items:
        raise ProviderError(f"YouTube-kanaal {channel_id} niet gevonden", retryable=False)
    st = items[0].get("statistics", {})
    return {"title": items[0]["snippet"]["title"], "subscribers": int(st.get("subscriberCount", 0)),
            "views": int(st.get("viewCount", 0)), "videos": int(st.get("videoCount", 0))}


# ---------- OAuth ----------

def oauth_url(state: str) -> str:
    if not oauth_available():
        raise ProviderNotConfigured("GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET ontbreken")
    q = {"client_id": get_secret("google_client_id"), "redirect_uri": get_settings().google_redirect_uri,
         "response_type": "code", "scope": " ".join(SCOPES), "access_type": "offline", "prompt": "consent",
         "include_granted_scopes": "true", "state": state}
    return f"{AUTH_URL}?{urlencode(q)}"


@wrap_transport_errors("google-oauth")
def exchange_code(code: str) -> dict:
    with http_client(30) as c:
        r = c.post(TOKEN_URL, data={"code": code, "client_id": get_secret("google_client_id"),
                                    "client_secret": get_secret("google_client_secret"),
                                    "redirect_uri": get_settings().google_redirect_uri,
                                    "grant_type": "authorization_code"})
    raise_for_status(r, "google-oauth")
    tok = r.json()
    tok["expires_at"] = time.time() + tok.get("expires_in", 3600) - 60
    return tok


@wrap_transport_errors("google-oauth")
def ensure_fresh(token: dict) -> tuple[dict, bool]:
    """Ververst het access-token indien verlopen. Retourneert (token, gewijzigd)."""
    if token.get("expires_at", 0) > time.time():
        return token, False
    if not token.get("refresh_token"):
        raise ProviderError("YouTube-koppeling verlopen: koppel het kanaal opnieuw", retryable=False)
    with http_client(30) as c:
        r = c.post(TOKEN_URL, data={"client_id": get_secret("google_client_id"),
                                    "client_secret": get_secret("google_client_secret"),
                                    "refresh_token": token["refresh_token"], "grant_type": "refresh_token"})
    raise_for_status(r, "google-oauth")
    new = {**token, **r.json()}
    new["expires_at"] = time.time() + new.get("expires_in", 3600) - 60
    return new, True


@wrap_transport_errors("youtube")
def my_channel(token: dict) -> dict:
    with http_client(30) as c:
        r = c.get(f"{DATA_API}/channels", params={"part": "snippet", "mine": "true"},
                  headers={"Authorization": f"Bearer {token['access_token']}"})
    raise_for_status(r, "youtube")
    items = r.json().get("items", [])
    if not items:
        raise ProviderError("Dit Google-account heeft geen YouTube-kanaal", retryable=False)
    return {"id": items[0]["id"], "title": items[0]["snippet"]["title"]}


@wrap_transport_errors("youtube")
def upload_video(token: dict, video: Path, title: str, description: str, tags: list[str], language: str,
                 privacy: str = "private", category_id: str = "22", made_for_kids: bool = False,
                 contains_synthetic_media: bool = True) -> str:
    """Resumable upload volgens de officiële Data API. Standaard PRIVÉ; openbaar alleen na expliciete goedkeuring."""
    if privacy not in PRIVACY:
        raise ProviderError(f"Ongeldige privacystatus {privacy}")
    meta = {"snippet": {"title": title[:100], "description": description[:5000], "tags": tags,
                        "categoryId": category_id, "defaultLanguage": language, "defaultAudioLanguage": language},
            "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": made_for_kids,
                       "containsSyntheticMedia": contains_synthetic_media}}
    size = video.stat().st_size
    auth = {"Authorization": f"Bearer {token['access_token']}"}
    with http_client(600) as c:
        init = c.post(UPLOAD_API, params={"uploadType": "resumable", "part": "snippet,status"},
                      headers={**auth, "Content-Type": "application/json; charset=UTF-8",
                               "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)},
                      content=json.dumps(meta))
        raise_for_status(init, "youtube")
        location = init.headers["Location"]
        with video.open("rb") as fh:
            r = c.put(location, headers={**auth, "Content-Type": "video/mp4", "Content-Length": str(size)},
                      content=fh.read())
    raise_for_status(r, "youtube")
    return r.json()["id"]


@wrap_transport_errors("youtube")
def set_thumbnail(token: dict, video_id: str, image: Path) -> None:
    with http_client(120) as c:
        r = c.post("https://www.googleapis.com/upload/youtube/v3/thumbnails/set", params={"videoId": video_id},
                   headers={"Authorization": f"Bearer {token['access_token']}", "Content-Type": "image/png"},
                   content=image.read_bytes())
    raise_for_status(r, "youtube")


@wrap_transport_errors("youtube-analytics")
def analytics_report(token: dict, start: date, end: date, video_id: str | None = None) -> dict:
    params = {"ids": "channel==MINE", "startDate": start.isoformat(), "endDate": end.isoformat(),
              "metrics": "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,"
                         "subscribersGained,likes,comments,shares", "dimensions": "day", "sort": "day"}
    if video_id:
        params["filters"] = f"video=={video_id}"
    with http_client(60) as c:
        r = c.get(ANALYTICS_API, params=params, headers={"Authorization": f"Bearer {token['access_token']}"})
    raise_for_status(r, "youtube-analytics")
    d = r.json()
    cols = [h["name"] for h in d.get("columnHeaders", [])]
    rows = [dict(zip(cols, row)) for row in d.get("rows", [])]
    totals = {k: sum(r_[k] for r_ in rows) for k in cols if k not in ("day", "averageViewDuration",
                                                                       "averageViewPercentage")}
    return {"rows": rows, "totals": totals}
