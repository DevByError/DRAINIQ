"""Rain outlook from Open-Meteo (free, no API key). Cached; fails soft so the
dashboard keeps working offline."""
from __future__ import annotations

import time

import httpx

_cache: dict[tuple[float, float], tuple[float, dict]] = {}
TTL_SECONDS = 15 * 60


def rain_outlook(lat: float, lon: float) -> dict:
    key = (round(lat, 2), round(lon, 2))
    now = time.time()
    hit = _cache.get(key)
    if hit and now - hit[0] < TTL_SECONDS:
        return hit[1]
    try:
        r = httpx.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lon,
                "hourly": "precipitation,precipitation_probability",
                "forecast_hours": 12,
                "timezone": "Asia/Kuala_Lumpur",
            },
            timeout=6.0,
        )
        r.raise_for_status()
        h = r.json()["hourly"]
        hours = [
            {"time": t, "mm": float(mm or 0), "prob": float(p or 0)}
            for t, mm, p in zip(h["time"], h["precipitation"], h["precipitation_probability"])
        ]
        data = {
            "available": True,
            "source": "Open-Meteo",
            "hours": hours,
            "next3h_mm": round(sum(x["mm"] for x in hours[:3]), 1),
            "next3h_max_prob": max((x["prob"] for x in hours[:3]), default=0.0),
        }
    except Exception:
        data = {"available": False, "source": "Open-Meteo", "hours": [], "next3h_mm": 0.0, "next3h_max_prob": 0.0}
    _cache[key] = (now, data)
    return data
