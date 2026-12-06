"""Malaysia-wide view: one summary per state from the sites and sensors in this system.

Only states that have a DRAINIQ site get numbers; every other state is reported with zeros
and has_data = False, so the map shows real coverage instead of invented values."""
from __future__ import annotations

import time
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import analytics as an
from . import service, simnet, simulator
from .models import Alert, Device, Reading, Site, utcnow

# code, official name, words that identify the state inside a site's region text
STATES: list[tuple[str, str, tuple[str, ...]]] = [
    ("JHR", "Johor", ("johor",)),
    ("KDH", "Kedah", ("kedah",)),
    ("KTN", "Kelantan", ("kelantan",)),
    ("MLK", "Melaka", ("melaka", "malacca")),
    ("NSN", "Negeri Sembilan", ("negeri sembilan",)),
    ("PHG", "Pahang", ("pahang",)),
    ("PNG", "Pulau Pinang", ("pulau pinang", "penang")),
    ("PRK", "Perak", ("perak",)),
    ("PLS", "Perlis", ("perlis",)),
    ("SBH", "Sabah", ("sabah",)),
    ("SWK", "Sarawak", ("sarawak",)),
    ("SGR", "Selangor", ("selangor",)),
    ("TRG", "Terengganu", ("terengganu",)),
    ("KUL", "Kuala Lumpur", ("kuala lumpur",)),
    ("LBN", "Labuan", ("labuan",)),
    ("PJY", "Putrajaya", ("putrajaya",)),
]
RANK = {"normal": 0, "watch": 1, "warning": 2, "danger": 3}
_hourly_cache: dict[str, tuple[float, list[dict]]] = {}


def state_of(region: str) -> str | None:
    r = (region or "").lower()
    # federal territories first: "Kuala Lumpur" sites must not count as Selangor
    for code, _, words in sorted(STATES, key=lambda s: s[0] not in ("KUL", "PJY", "LBN")):
        if any(w in r for w in words):
            return code
    return None


def bankfull_cm(site: Site) -> float:
    """Depth at which the drain is full (the sensor needs ~4 cm of air under it)."""
    return max(site.mount_height_cm - 4.0, 1.0)


def drain_link(site: Site, level_cm: float, flow_lps: float) -> dict:
    full = bankfull_cm(site)
    q_full = an.manning_flow_lps(full, site.channel_width_cm, site.channel_slope, site.manning_n)
    return {
        "bankfull_cm": round(full, 1),
        "capacity_pct": round(100 * max(level_cm, 0) / full, 1),
        "flow_full_lps": round(q_full, 2),
        "flow_capacity_pct": round(100 * flow_lps / q_full, 1) if q_full > 0 else 0.0,
        "freeboard_cm": round(full - level_cm, 1),
    }


def hourly(db: Session, site: Site, device_ids: list[str], hours: int = 24) -> list[dict]:
    """Per hour: peak and mean level, mean estimated flow, water volume passed, alerts raised."""
    key = f"{site.id}:{','.join(device_ids)}"
    hit = _hourly_cache.get(key)
    if hit and time.time() - hit[0] < 30:
        return hit[1]
    now = utcnow().replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    out = []
    for i in range(hours, 0, -1):
        a, b = now - timedelta(hours=i), now - timedelta(hours=i - 1)
        mx, avg, n = (None, None, 0)
        if device_ids:
            mx, avg, n = db.execute(
                select(func.max(Reading.smooth_cm), func.avg(Reading.smooth_cm), func.count())
                .where(Reading.device_id.in_(device_ids), Reading.flag == "ok", Reading.ts >= a, Reading.ts < b)
            ).one()
        al = db.scalar(select(func.count()).select_from(Alert).where(
            Alert.device_id.in_(device_ids), Alert.severity != "info", Alert.created_at >= a, Alert.created_at < b)) if device_ids else 0
        avg = float(avg) if avg is not None else 0.0
        q = an.manning_flow_lps(avg, site.channel_width_cm, site.channel_slope, site.manning_n) if n else 0.0
        # volume uses the share of the hour that actually had readings, so a half hour of data is not doubled
        span = min(1.0, max(0.0, ((min(b, utcnow()) - a).total_seconds()) / 3600.0))
        out.append({
            "t": service.iso(a),
            "level_max": round(float(mx), 2) if mx is not None else 0.0,
            "level_avg": round(avg, 2),
            "flow_avg_lps": round(q, 2),
            "volume_m3": round(q * 3600 * span / 1000.0, 2) if n else 0.0,
            "alerts": int(al or 0),
            "samples": int(n or 0),
        })
    _hourly_cache[key] = (time.time(), out)
    return out


def summary(db: Session) -> dict:
    now = utcnow()
    sites = db.scalars(select(Site)).all()
    by_state: dict[str, list[Site]] = {}
    for s in sites:
        code = state_of(s.region)
        if code:
            by_state.setdefault(code, []).append(s)

    states, hourly_by_state = [], {}
    for code, name, _ in STATES:
        row = {"code": code, "name": name, "has_data": False, "sites": 0, "sensors": 0, "online": 0,
               "level_cm": 0.0, "state": "normal", "risk": 0, "flow_lps": 0.0, "capacity_pct": 0.0,
               "flow_capacity_pct": 0.0, "eta_danger_min": None, "alerts_24h": 0, "active_alerts": 0,
               "peak_level_24h": 0.0, "volume_24h_m3": 0.0, "rain_next3h_mm": 0.0, "points": [], "simulated": 0}
        for s in by_state.get(code, []):
            ov = service.site_overview(db, s)
            devs = db.scalars(select(Device).where(Device.site_id == s.id)).all()
            ids = [d.id for d in devs]
            row["sites"] += 1
            row["sensors"] += len(devs)
            row["online"] += sum(1 for d in devs if service.device_status(d, now) == "online")
            live = ov.get("live")
            point = {"id": ov.get("primary_device"), "name": s.name, "region": s.region, "lat": s.lat, "lon": s.lon, "simulated": False,
                     "state": live["state"] if live else "normal", "level_cm": live["level_cm"] if live else None,
                     "flow_lps": live["flow_lps"] if live else None, "risk": live["risk"] if live else 0}
            row["points"].append(point)
            if ids:
                row["alerts_24h"] += int(db.scalar(select(func.count()).select_from(Alert).where(
                    Alert.device_id.in_(ids), Alert.severity != "info", Alert.created_at >= now - timedelta(hours=24))) or 0)
                row["active_alerts"] += int(db.scalar(select(func.count()).select_from(Alert).where(
                    Alert.device_id.in_(ids), Alert.severity != "info", Alert.active.is_(True))) or 0)
            hrs = hourly(db, s, ids)
            hourly_by_state[code] = hrs
            row["volume_24h_m3"] = round(row["volume_24h_m3"] + sum(h["volume_m3"] for h in hrs), 1)
            if ov.get("rain"):
                row["rain_next3h_mm"] = max(row["rain_next3h_mm"], ov["rain"]["next3h_mm"])
            if not live:
                continue
            row["has_data"] = True
            link = drain_link(s, live["level_cm"], live["flow_lps"])
            if RANK[live["state"]] >= RANK[row["state"]] or live["risk"] > row["risk"]:
                row.update(level_cm=live["level_cm"], capacity_pct=link["capacity_pct"],
                           flow_capacity_pct=link["flow_capacity_pct"], eta_danger_min=live["eta_danger_min"])
                if RANK[live["state"]] > RANK[row["state"]]:
                    row["state"] = live["state"]
            row["risk"] = max(row["risk"], live["risk"])
            row["flow_lps"] = round(row["flow_lps"] + live["flow_lps"], 2)
            row["peak_level_24h"] = max(row["peak_level_24h"], live["peak_level_cm_24h"])
        states.append(row)

    sim = simulator.status()
    if sim["running"]:
        _add_simulated(states, hourly_by_state, sim["scenario"])

    with_data = [s for s in states if s["has_data"]]
    worst = max(with_data, key=lambda s: (RANK[s["state"]], s["risk"]), default=None)
    return {
        "now": service.iso(now),
        "states": states,
        "hourly": hourly_by_state,
        "totals": {
            "states_total": len(STATES),
            "states_monitored": sum(1 for s in states if s["sensors"]),
            "sites": sum(s["sites"] for s in states),
            "sensors": sum(s["sensors"] for s in states),
            "online": sum(s["online"] for s in states),
            "max_risk": max((s["risk"] for s in states), default=0),
            "worst_state": worst["code"] if worst else None,
            "flow_lps": round(sum(s["flow_lps"] for s in states), 2),
            "alerts_24h": sum(s["alerts_24h"] for s in states),
            "active_alerts": sum(s["active_alerts"] for s in states),
            "volume_24h_m3": round(sum(s["volume_24h_m3"] for s in states), 1),
            "simulated_sensors": sum(s["simulated"] for s in states),
        },
        "simulation": {"running": sim["running"], "scenario": sim["scenario"]},
    }


def _add_simulated(states: list[dict], hourly_by_state: dict, scenario: str) -> None:
    """Add the simulated nationwide sensors (only while the simulator runs) on top of the real ones."""
    now_live = simnet.live(scenario, simulator.state.started)
    for row in states:
        devs = now_live.get(row["code"], [])
        if not devs:
            continue
        row["simulated"] = len(devs)
        row["sites"] += len(devs)
        row["sensors"] += len(devs)
        row["online"] += len(devs)
        row["has_data"] = True
        for d in devs:
            row["points"].append({k: d[k] for k in ("id", "name", "lat", "lon", "simulated", "state", "level_cm", "flow_lps", "risk")}
                                 | {"region": row["name"]})
            row["flow_lps"] = round(row["flow_lps"] + d["flow_lps"], 2)
            row["rain_next3h_mm"] = max(row["rain_next3h_mm"], d["rain_next3h_mm"])
            if (RANK[d["state"]], d["risk"]) > (RANK[row["state"]], row["risk"]):
                row.update(state=d["state"], risk=d["risk"], level_cm=d["level_cm"], capacity_pct=d["capacity_pct"],
                           flow_capacity_pct=d["flow_capacity_pct"], eta_danger_min=d["eta_danger_min"])
        hrs = simnet.hourly(row["code"], scenario, simulator.state.started)
        real = hourly_by_state.get(row["code"])
        if real:
            hrs = [{**h, "level_max": max(h["level_max"], r["level_max"]), "volume_m3": round(h["volume_m3"] + r["volume_m3"], 1),
                    "alerts": h["alerts"] + r["alerts"], "samples": h["samples"] + r["samples"]} for h, r in zip(hrs, real)]
        hourly_by_state[row["code"]] = hrs
        row["peak_level_24h"] = max(row["peak_level_24h"], max(h["level_max"] for h in hrs))
        row["volume_24h_m3"] = round(sum(h["volume_m3"] for h in hrs), 1)
        row["alerts_24h"] = sum(h["alerts"] for h in hrs)
        row["active_alerts"] += sum(1 for d in devs if RANK[d["state"]] >= 2)
