import httpx

from homepage_api.models import Weather
from homepage_api.settings import Settings

API_URL = "https://api.open-meteo.com/v1/forecast"


def _snow_cm(metres: object) -> float | None:
    if not isinstance(metres, int | float) or metres < 0:
        return None
    return round(metres * 100, 1)


async def fetch_weather(client: httpx.AsyncClient, settings: Settings) -> Weather | None:
    if settings.weather_lat is None or settings.weather_lon is None:
        return None
    try:
        resp = await client.get(
            API_URL,
            params={
                "latitude": settings.weather_lat,
                "longitude": settings.weather_lon,
                "current": "temperature_2m,weather_code,is_day,wind_speed_10m,snow_depth",
                "daily": "sunrise,sunset",
                "forecast_days": 1,
                "timezone": "Europe/Berlin",
            },
        )
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPStatusError as exc:
        raise RuntimeError(f"Open-Meteo HTTP {exc.response.status_code}") from None
    except (httpx.HTTPError, ValueError) as exc:
        raise RuntimeError(f"Open-Meteo request failed: {type(exc).__name__}") from None
    try:
        current = data["current"]
        daily = data.get("daily") if isinstance(data.get("daily"), dict) else {}
        sunrises = daily.get("sunrise")
        sunsets = daily.get("sunset")
        sunrise = (
            sunrises[0]
            if isinstance(sunrises, list) and sunrises and isinstance(sunrises[0], str)
            else None
        )
        sunset = (
            sunsets[0]
            if isinstance(sunsets, list) and sunsets and isinstance(sunsets[0], str)
            else None
        )
        return Weather(
            temp_c=current["temperature_2m"],
            code=current["weather_code"],
            is_day=bool(current["is_day"]),
            wind_kmh=current["wind_speed_10m"],
            sunrise=sunrise,
            sunset=sunset,
            snow_cm=_snow_cm(current.get("snow_depth")),
        )
    except (KeyError, TypeError, ValueError):
        raise RuntimeError("Open-Meteo response had an unexpected shape") from None
