from datetime import UTC, datetime, timedelta

import httpx

from homepage_api.models import Music
from homepage_api.settings import Settings

API_URL = "https://ws.audioscrobbler.com/2.0/"
RECENT_WINDOW = timedelta(hours=6)


def _https(value: object) -> str | None:
    return value if isinstance(value, str) and value.startswith("https://") else None


def _parse_iso(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)


async def _fetch_from_tidalwave(
    client: httpx.AsyncClient, settings: Settings, now: datetime
) -> Music | None:
    token = settings.tidalwave_share_token
    if not token:
        return None
    base = settings.tidalwave_url.rstrip("/")
    share_url = f"{base}/s/{token}"
    resp = await client.get(f"{base}/shared/{token}/now-playing")
    resp.raise_for_status()
    data = resp.json()
    if isinstance(data, dict) and data.get("track") and data.get("artist"):
        return Music(
            state="playing",
            track=str(data["track"]),
            artist=str(data["artist"]),
            album=str(data["album"]) if data.get("album") else None,
            image=_https(data.get("image_url")),
            url=share_url,
            played_at=None,
        )
    if settings.lastfm_api_key:
        return None
    recent_resp = await client.get(f"{base}/shared/{token}/recent", params={"limit": 1})
    recent_resp.raise_for_status()
    rows = recent_resp.json()
    if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
        return None
    latest = rows[0]
    played_at = _parse_iso(latest.get("played_at"))
    if played_at is None or now - played_at > RECENT_WINDOW:
        return None
    if not latest.get("track") or not latest.get("artist"):
        return None
    return Music(
        state="recent",
        track=str(latest["track"]),
        artist=str(latest["artist"]),
        album=str(latest["album"]) if latest.get("album") else None,
        image=_https(latest.get("image_url")),
        url=share_url,
        played_at=played_at,
    )


async def fetch_music(client: httpx.AsyncClient, settings: Settings, now: datetime) -> Music | None:
    if settings.tidalwave_share_token:
        try:
            tw = await _fetch_from_tidalwave(client, settings, now)
        except (httpx.HTTPError, ValueError):
            if not settings.lastfm_api_key:
                raise RuntimeError("tidalwave now-playing request failed") from None
            tw = None
        if tw is not None:
            return tw
    if not settings.lastfm_api_key:
        return None
    try:
        resp = await client.get(
            API_URL,
            params={
                "method": "user.getrecenttracks",
                "user": settings.lastfm_user,
                "api_key": settings.lastfm_api_key,
                "format": "json",
                "limit": "1",
            },
        )
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPStatusError as exc:
        raise RuntimeError(f"Last.fm HTTP {exc.response.status_code}") from None
    except (httpx.HTTPError, ValueError) as exc:
        raise RuntimeError(f"Last.fm request failed: {type(exc).__name__}") from None
    if "error" in data:
        raise RuntimeError(f"Last.fm error {data['error']}: {data.get('message', '')}")
    return _parse_music(data, now)


def _parse_music(data: dict, now: datetime) -> Music | None:
    tracks = data.get("recenttracks", {}).get("track") or []
    if isinstance(tracks, dict):
        tracks = [tracks]
    if not tracks:
        return None
    t = tracks[0]
    if t.get("@attr", {}).get("nowplaying") == "true":
        state, played_at = "playing", None
    elif "date" in t:
        played_at = datetime.fromtimestamp(int(t["date"]["uts"]), tz=UTC)
        if now - played_at > RECENT_WINDOW:
            return None
        state = "recent"
    else:
        return None
    return Music(
        state=state,
        track=t["name"],
        artist=t["artist"]["#text"],
        album=(t.get("album") or {}).get("#text") or None,
        image=_extralarge_image(t),
        url=t.get("url") or None,
        played_at=played_at,
    )


def _extralarge_image(track: dict) -> str | None:
    for img in track.get("image") or []:
        if img.get("size") == "extralarge":
            return img.get("#text") or None
    return None
