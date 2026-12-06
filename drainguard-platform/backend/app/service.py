"""Core domain logic: ingest a reading, build the live picture of a site,
and evaluate alerts."""
from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import analytics as an
from . import notify
from .models import Alert, Device, Reading, Site, utcnow
from .weather import rain_outlook

ONLINE_S = 10
STALE_S = 60
_last_eval: dict[str, float] = {}
_lock = threading.Lock()


def epoch(dt: datetime) -> float:
    """Seconds since epoch for a naive-UTC datetime, independent of the server's time zone."""
    return dt.replace(tzinfo=timezone.utc).timestamp()


def iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def get_site(db: Session) -> Site:
    return db.scalars(select(Site).limit(1)).one()


def ensure_device(db: Session, device_id: str, site: Site, simulated: bool = False, name: str | None = None) -> Device:
    dev = db.get(Device, device_id)
    if not dev:
        dev = Device(id=device_id, site_id=site.id, name=name or f"Level sensor {device_id}", simulated=simulated)
        db.add(dev)
        db.flush()
    return dev


OBSTRUCTION_NOISE_CM = 2.0     # sensor noise allowed on top of the physical limit
PERSIST_S = 20                 # a level must stay high this long before an alert is raised


def judge(distance_cm: float | None, mount_cm: float, recent: list[tuple], ref: tuple | None, ts: datetime, max_rise_cm_min: float, guard: bool = False) -> tuple[float | None, str, float | None]:
    """Classify one raw reading. `recent` = previous readings that had a level, newest first,
    as (level_cm, flag, smooth_cm, ts). `ref` = the latest TRUSTED reading as (level_cm, smooth_cm, ts),
    kept separately because a long obstruction would push it out of `recent`. Returns (level_cm, flag, smooth_cm).

    Plausibility gate (only when `guard` is on): water cannot change level faster than `max_rise_cm_min`. A reading that
    differs from the last trusted one by more than that allows is an object in front of the
    sensor (hand, leaf, bag) and is flagged "obstruction". The allowance grows with time, so if
    the level really did change while nothing was trusted, it is accepted again later."""
    level, flag = an.level_from_distance(distance_cm, mount_cm)
    if level is None:
        return None, flag, None
    if guard and ref is not None:
        dt = max((ts - ref[2]).total_seconds(), 0.0)
        if abs(level - ref[0]) > max_rise_cm_min / 60.0 * dt + OBSTRUCTION_NOISE_CM:
            return level, "obstruction", None
    good = [lv for lv, fl, _, _t in reversed(recent) if fl == "ok"]
    if not good and ref is not None:
        good = [ref[0]]
    if an.is_spike(good, level):
        # A real step change looks like a spike at first. If the previous two readings were
        # also rejected and agree with this one, accept it as the new level (3 in a row).
        last2 = recent[:2]
        agree = len(last2) == 2 and all(fl == "spike" and abs(lv - level) <= 3.0 for lv, fl, _, _t in last2)
        if not agree:
            flag = "spike"
    smooth = None
    if flag == "ok":
        # median of the last few good readings, then ease towards it: steady display, still follows real rises
        prev = ref[1] if ref is not None else None
        m = float(np.median(good[-4:] + [level]))
        smooth = m if prev is None else prev + 0.5 * (m - prev)
    return level, flag, smooth


def ingest(db: Session, device_id: str, distance_cm: float | None, ts: datetime | None = None, simulated: bool = False) -> Reading:
    site = get_site(db)
    dev = ensure_device(db, device_id, site, simulated)
    ts = ts or utcnow()
    recent = db.execute(
        select(Reading.level_cm, Reading.flag, Reading.smooth_cm, Reading.ts).where(Reading.device_id == device_id, Reading.level_cm.is_not(None))
        .order_by(Reading.ts.desc()).limit(8)
    ).all()
    ref = db.execute(
        select(Reading.level_cm, Reading.smooth_cm, Reading.ts)
        .where(Reading.device_id == device_id, Reading.flag == "ok", Reading.smooth_cm.is_not(None))
        .order_by(Reading.ts.desc()).limit(1)
    ).first()
    level, flag, smooth = judge(distance_cm, site.mount_height_cm, list(recent), tuple(ref) if ref else None, ts, site.max_rise_cm_min, site.object_guard)
    row = Reading(device_id=device_id, ts=ts, distance_cm=distance_cm, level_cm=level, smooth_cm=smooth, flag=flag)
    db.add(row)
    dev.last_seen = ts
    db.commit()
    evaluate_alerts(db, site, dev)
    return row


def recompute(db: Session, site: Site, hours: float = 24.0) -> int:
    """Re-derive level / flag / smoothing for recent history from the stored raw distances.
    Called when the sensor height changes so the charts reflect the new setting immediately."""
    since = utcnow() - timedelta(hours=hours)
    rows = db.scalars(select(Reading).where(Reading.ts >= since).order_by(Reading.device_id, Reading.ts)).all()
    recent: dict[str, list[tuple]] = {}
    refs: dict[str, tuple | None] = {}
    for r in rows:
        hist = recent.setdefault(r.device_id, [])
        r.level_cm, r.flag, r.smooth_cm = judge(r.distance_cm, site.mount_height_cm, hist, refs.get(r.device_id), r.ts, site.max_rise_cm_min, site.object_guard)
        if r.level_cm is not None:
            hist.insert(0, (r.level_cm, r.flag, r.smooth_cm, r.ts))
            del hist[8:]
        if r.flag == "ok" and r.smooth_cm is not None:
            refs[r.device_id] = (r.level_cm, r.smooth_cm, r.ts)
    db.commit()
    return len(rows)


def signal_info(db: Session, device_id: str, now: datetime) -> dict:
    """What the sensor is actually doing, including faults - used to explain a missing level."""
    rows = db.execute(
        select(Reading.ts, Reading.distance_cm, Reading.flag).where(Reading.device_id == device_id)
        .order_by(Reading.ts.desc()).limit(30)
    ).all()
    if not rows:
        return {}
    last = rows[0]
    return {
        "last_raw_cm": round(last.distance_cm, 1) if last.distance_cm is not None else None,
        "last_flag": last.flag,
        "last_at": iso(last.ts),
        "ok_of_last_30": sum(1 for r in rows if r.flag == "ok"),
        "of": len(rows),
        "median_raw_cm": round(float(np.median([r.distance_cm for r in rows if r.distance_cm is not None])), 1)
        if any(r.distance_cm is not None for r in rows) else None,
    }


# ---------------------------------------------------------------- live picture

def device_status(dev: Device, now: datetime) -> str:
    if not dev.last_seen:
        return "offline"
    age = (now - dev.last_seen).total_seconds()
    return "online" if age <= ONLINE_S else "stale" if age <= STALE_S else "offline"


def _series(db: Session, device_id: str, minutes: float, now: datetime):
    since = now - timedelta(minutes=minutes)
    rows = db.execute(
        select(Reading.ts, Reading.smooth_cm.label("level_cm"), Reading.distance_cm, Reading.flag)
        .where(Reading.device_id == device_id, Reading.ts >= since).order_by(Reading.ts)
    ).all()
    return rows


def device_summary(db: Session, site: Site, dev: Device, now: datetime) -> dict:
    rows = _series(db, dev.id, 5, now)
    good = [r for r in rows if r.flag == "ok" and r.level_cm is not None]
    last5 = [r for r in rows if r.ts >= now - timedelta(minutes=5)]
    health = round(100 * sum(1 for r in last5 if r.flag == "ok") / len(last5)) if last5 else 0
    latest = good[-1] if good else None
    smooth = float(np.median([r.level_cm for r in good[-3:]])) if good else None   # same smoothing as the main gauge
    return {
        "id": dev.id,
        "name": dev.name,
        "kind": dev.kind,
        "simulated": dev.simulated,
        "status": device_status(dev, now),
        "last_seen": iso(dev.last_seen),
        "health_pct": health,
        "samples_last_5min": len(last5),
        "level_cm": round(smooth, 2) if latest else None,
        "distance_cm": round(latest.distance_cm, 1) if latest else None,
        "state": an.classify(smooth, site.thr_watch_cm, site.thr_warning_cm, site.thr_danger_cm),
    }


def site_overview(db: Session, site: Site, device_id: str | None = None) -> dict:
    now = utcnow()
    devices = db.scalars(select(Device).where(Device.site_id == site.id).order_by(Device.id)).all()
    dev_summaries = [device_summary(db, site, d, now) for d in devices]
    primary = None
    if device_id:
        primary = next((d for d in devices if d.id == device_id), None)
    if primary is None:
        # the most recently seen real device, else the most recently seen of any kind
        ordered = sorted(devices, key=lambda d: (device_status(d, now) != 'online', d.simulated, d.id))
        primary = ordered[0] if ordered else None

    out = {
        "now": iso(now),
        "site": site_dict(site),
        "devices": dev_summaries,
        "primary_device": primary.id if primary else None,
        "live": None,
    }
    if not primary:
        return out
    out["signal"] = signal_info(db, primary.id, now)

    # Recent window for the live numbers and forecast; long-range stats come from SQL aggregates
    # so the dashboard stays fast however many readings per second the sensor sends.
    rows = _series(db, primary.id, 20, now)
    good = [r for r in rows if r.flag == "ok" and r.level_cm is not None]
    if not good:
        last = db.execute(
            select(Reading.ts, Reading.smooth_cm.label("level_cm"), Reading.distance_cm, Reading.flag)
            .where(Reading.device_id == primary.id, Reading.flag == "ok", Reading.smooth_cm.is_not(None))
            .order_by(Reading.ts.desc()).limit(1)
        ).first()
        if not last:
            return out
        good = [last]
    ok24 = (Reading.device_id == primary.id, Reading.flag == "ok", Reading.ts >= now - timedelta(hours=24))
    mx_d, mn_d, mx_l, n24 = db.execute(
        select(func.max(Reading.distance_cm), func.min(Reading.distance_cm), func.max(Reading.smooth_cm), func.count()).where(*ok24)
    ).one()
    avg_1h, max_1h = db.execute(
        select(func.avg(Reading.distance_cm), func.max(Reading.distance_cm))
        .where(Reading.device_id == primary.id, Reading.flag == "ok", Reading.ts >= now - timedelta(hours=1))
    ).one()
    latest = good[-1]
    t0 = epoch(now)
    arr_t = np.array([(epoch(r.ts) - t0) / 60.0 for r in good])
    arr_l = np.array([r.level_cm for r in good])
    win = arr_t >= -15
    fc = an.forecast_level(
        arr_t[win], arr_l[win], site.thr_warning_cm, site.thr_danger_cm,
        rain_mm_next_hours=(rain_outlook(site.lat, site.lon)["next3h_mm"] / 3.0),
        max_level_cm=site.mount_height_cm - 4.0,
    )
    rain = rain_outlook(site.lat, site.lon)
    level = float(np.median(arr_l[-3:]))
    rate = fc.rise_rate_cm_min if fc else 0.0
    risk, parts = an.risk_score(
        level, rate, site.thr_danger_cm, fc.eta_danger_min if fc else None,
        rain["next3h_max_prob"], rain["next3h_mm"],
    )
    state = an.classify(level, site.thr_watch_cm, site.thr_warning_cm, site.thr_danger_cm)
    out["live"] = {
        "device_id": primary.id,
        "distance_cm": round(site.mount_height_cm - level, 1),   # smoothed, consistent with the gauge
        "raw_distance_cm": round(latest.distance_cm, 1),
        "signal_age_s": round((now - latest.ts).total_seconds(), 1),
        "level_cm": round(level, 2),
        "level_pct_of_danger": round(100 * level / site.thr_danger_cm, 1),
        "flow_lps": round(an.manning_flow_lps(level, site.channel_width_cm, site.channel_slope, site.manning_n), 2),
        "drain": _drain_link(site, level),
        "rise_rate_cm_min": rate,
        "state": state,
        "risk": risk,
        "risk_parts": parts,
        "confidence": fc.confidence if fc else None,
        "eta_warning_min": fc.eta_warning_min if fc else None,
        "eta_danger_min": fc.eta_danger_min if fc else None,
        "eta_danger_range": list(fc.eta_danger_range) if fc else None,
        "eta_warning_range": list(fc.eta_warning_range) if fc else None,
        "peak_distance_cm_24h": round(mx_d, 1) if mx_d is not None else None,
        "min_distance_cm_24h": round(mn_d, 1) if mn_d is not None else None,
        "peak_level_cm_24h": round(mx_l, 2) if mx_l is not None else round(level, 2),
        "avg_distance_cm_1h": round(float(avg_1h), 1) if avg_1h is not None else None,
        "peak_distance_cm_1h": round(max_1h, 1) if max_1h is not None else None,
        "samples_24h": int(n24),
        "last_reading": iso(latest.ts),
    }
    out["rain"] = rain
    return out


def _drain_link(site: Site, level: float) -> dict:
    from .regions import drain_link   # local import: regions imports this module
    return drain_link(site, level, an.manning_flow_lps(level, site.channel_width_cm, site.channel_slope, site.manning_n))


def forecast_for(db: Session, site: Site, device_id: str) -> dict:
    now = utcnow()
    rows = [r for r in _series(db, device_id, 20, now) if r.flag == "ok" and r.level_cm is not None]
    if len(rows) < 8:
        return {"ready": False, "points": []}
    t0 = epoch(now)
    t = np.array([(epoch(r.ts) - t0) / 60.0 for r in rows])
    l = np.array([r.level_cm for r in rows])
    rain = rain_outlook(site.lat, site.lon)
    fc = an.forecast_level(t, l, site.thr_warning_cm, site.thr_danger_cm, rain["next3h_mm"] / 3.0, max_level_cm=site.mount_height_cm - 4.0)
    if not fc:
        return {"ready": False, "points": []}
    pts = [
        {"t": iso(now + timedelta(minutes=h)), "median": m, "low": lo, "high": hi}
        for h, m, lo, hi in zip(fc.horizon_min, fc.median, fc.low, fc.high)
    ]
    return {"ready": True, "points": pts, "rise_rate_cm_min": fc.rise_rate_cm_min, "sigma_cm": fc.sigma_cm,
            "confidence": fc.confidence}


def site_dict(site: Site) -> dict:
    return {c: getattr(site, c) for c in (
        "id", "name", "region", "lat", "lon", "mount_height_cm", "channel_width_cm", "channel_slope",
        "manning_n", "thr_watch_cm", "thr_warning_cm", "thr_danger_cm", "max_rise_cm_min", "object_guard")}


# ---------------------------------------------------------------------- alerts

def _active(db: Session, device_id: str, kind: str) -> Alert | None:
    return db.scalars(select(Alert).where(Alert.device_id == device_id, Alert.kind == kind, Alert.active == True)).first()  # noqa: E712


def _notify_async(subject: str, text: str) -> None:
    threading.Thread(target=notify.send_all, args=(subject, text), daemon=True).start()


def _raise(db: Session, dev_id: str, kind: str, severity: str, title: str, message: str, eta: datetime | None, site: Site) -> None:
    now = utcnow()
    cur = _active(db, dev_id, kind)
    rank = {"info": 0, "watch": 1, "warning": 2, "danger": 3}
    if cur:
        escalated = rank[severity] > rank.get(cur.notified_severity or "info", 0)
        cur.severity, cur.title, cur.message, cur.eta_at, cur.updated_at = severity, title, message, eta, now
        if escalated:
            cur.notified_severity = severity
            _notify_async(f"[DRAINIQ] {title}", f"{message}\nSite: {site.name}")
        db.commit()
        return
    alert = Alert(device_id=dev_id, kind=kind, severity=severity, title=title, message=message, eta_at=eta,
                  notified_severity=severity if severity != "info" else None)
    db.add(alert)
    db.commit()
    if severity != "info":
        _notify_async(f"[DRAINIQ] {title}", f"{message}\nSite: {site.name}")


def _clear(db: Session, dev_id: str, kind: str) -> None:
    cur = _active(db, dev_id, kind)
    if cur:
        cur.active, cur.resolved_at = False, utcnow()
        db.commit()


def evaluate_alerts(db: Session, site: Site, dev: Device) -> None:
    """Throttled to once per 4 s per device."""
    with _lock:
        import time
        if time.time() - _last_eval.get(dev.id, 0) < 4:
            return
        _last_eval[dev.id] = time.time()

    now = utcnow()
    rows = [r for r in _series(db, dev.id, 20, now) if r.flag == "ok" and r.level_cm is not None]
    last_rows = _series(db, dev.id, 2, now)
    flags = [r.flag for r in last_rows[-30:]]
    bad = [f for f in flags if f != "ok"]
    if len(last_rows) >= 15 and len(bad) / len(flags) >= 0.5:
        top = max(set(bad), key=bad.count)
        if top == "obstruction":
            _raise(db, dev.id, "device", "info", f"{dev.id}: possible object in front of the sensor",
                   "The reading changed faster than water can. It is being ignored, so no flood alert is raised. Remove anything between the sensor and the water.",
                   None, site)
        else:
            _raise(db, dev.id, "device", "warning", f"{dev.id}: sensor not reading properly",
                   "More than half of the latest readings failed (no echo, out of range, or farther than the channel bottom). Check that the sensor faces a flat surface, the wiring, and the sensor height setting.",
                   None, site)
    else:
        _clear(db, dev.id, "device")

    # Alerts need the level to *stay* high: a short block in front of the sensor must not raise a flood alert.
    persist = PERSIST_S if site.object_guard else 6          # guard off = react fast (demo mode)
    window = [r for r in rows if (now - r.ts).total_seconds() <= persist]
    sustained = (len(window) >= 4 and (now - window[0].ts).total_seconds() >= persist - 6) if site.object_guard else len(window) >= 2
    if not sustained:
        return
    level = min(r.level_cm for r in window)
    state = an.classify(level, site.thr_watch_cm, site.thr_warning_cm, site.thr_danger_cm)
    if state != "normal":
        thr = {"watch": site.thr_watch_cm, "warning": site.thr_warning_cm, "danger": site.thr_danger_cm}[state]
        _raise(db, dev.id, "level", state, f"{dev.id}: water level at {state} stage",
               (f"Water level has stayed at {level:.1f} cm or higher for {PERSIST_S} s, above the {state} mark of {thr:.0f} cm."
                if site.object_guard else f"Water level is {level:.1f} cm, above the {state} mark of {thr:.0f} cm."), None, site)
    else:
        _clear(db, dev.id, "level")

    # Forecast alert: something is coming (only for a sustained rise)
    t0 = epoch(now)
    t = np.array([(epoch(r.ts) - t0) / 60.0 for r in rows])
    l = np.array([r.level_cm for r in rows])
    tw = np.array([(epoch(r.ts) - t0) / 60.0 for r in window])
    lw = np.array([r.level_cm for r in window])
    rain = rain_outlook(site.lat, site.lon)
    fc = an.forecast_level(t, l, site.thr_warning_cm, site.thr_danger_cm, rain["next3h_mm"] / 3.0, max_level_cm=site.mount_height_cm - 4.0)
    if not fc or fc.rise_rate_cm_min < 0.05 or (site.object_guard and an.theil_sen_slope(tw, lw) < 0.05):
        _clear(db, dev.id, "forecast")
        return
    for sev, eta_min, rng, label in (
        ("danger", fc.eta_danger_min, fc.eta_danger_range, "danger"),
        ("warning", fc.eta_warning_min, fc.eta_warning_range, "warning"),
    ):
        if eta_min is not None and 0 < eta_min <= 40:
            lo = rng[0] if rng[0] is not None else eta_min
            hi = rng[1] if rng[1] is not None else eta_min
            _raise(
                db, dev.id, "forecast", sev,
                f"{dev.id}: expected to reach {label} level in about {eta_min:.0f} min",
                f"At the current rise of {fc.rise_rate_cm_min * 60:.0f} cm/hour, water is forecast to reach the {label} mark "
                f"in ~{eta_min:.0f} min (likely {lo:.0f}-{hi:.0f} min).",
                now + timedelta(minutes=eta_min), site,
            )
            return
    _clear(db, dev.id, "forecast")
