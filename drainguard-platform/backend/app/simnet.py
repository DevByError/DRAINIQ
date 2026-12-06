"""Simulated nationwide drain network for demos.

While the simulator runs, every state gets several simulated drain sensors in real towns.
Their levels follow the chosen scenario (calm / storm / flash), with each state hit at a
different time and strength, so the Malaysia map, charts and table show a realistic picture.
Nothing here is written to the database: it is computed on request and disappears when the
simulator stops. Every simulated sensor is marked simulated=True for the dashboard."""
from __future__ import annotations

import math
import random
import time
from datetime import datetime, timedelta

from . import analytics as an

# state code -> (how hard storms hit it, storm arrival delay in s, towns)
# Strength reflects typical monsoon exposure: east coast highest, small territories lowest.
NETWORK: dict[str, tuple[float, float, list[tuple[str, float, float]]]] = {
    "JHR": (0.95, 60, [("Johor Bahru", 1.4927, 103.7414), ("Batu Pahat", 1.8548, 102.9325), ("Muar", 2.0442, 102.5689), ("Kluang", 2.0251, 103.3328), ("Segamat", 2.5148, 102.8158)]),
    "KDH": (0.75, 150, [("Alor Setar", 6.1248, 100.3678), ("Sungai Petani", 5.6470, 100.4877), ("Kulim", 5.3650, 100.5617), ("Kuah", 6.3170, 99.8500)]),
    "KTN": (1.15, 0, [("Kota Bharu", 6.1254, 102.2381), ("Pasir Mas", 6.0493, 102.1399), ("Tumpat", 6.1978, 102.1710), ("Kuala Krai", 5.5307, 102.2000), ("Gua Musang", 4.8823, 101.9686)]),
    "MLK": (0.70, 90, [("Melaka City", 2.1896, 102.2501), ("Alor Gajah", 2.3804, 102.2089), ("Jasin", 2.3096, 102.4281)]),
    "NSN": (0.72, 100, [("Seremban", 2.7258, 101.9424), ("Port Dickson", 2.5228, 101.7959), ("Nilai", 2.8139, 101.7973), ("Kuala Pilah", 2.7389, 102.2487)]),
    "PHG": (1.05, 25, [("Kuantan", 3.8077, 103.3260), ("Temerloh", 3.4502, 102.4175), ("Pekan", 3.4920, 103.3896), ("Bentong", 3.5216, 101.9086), ("Jerantut", 3.9360, 102.3626)]),
    "PNG": (0.85, 140, [("George Town", 5.4141, 100.3288), ("Butterworth", 5.3991, 100.3638), ("Bukit Mertajam", 5.3631, 100.4667), ("Bayan Lepas", 5.2945, 100.2593)]),
    "PRK": (0.80, 120, [("Ipoh", 4.5975, 101.0901), ("Taiping", 4.8500, 100.7333), ("Teluk Intan", 4.0259, 101.0213), ("Kuala Kangsar", 4.7731, 100.9342), ("Sitiawan", 4.2167, 100.7000)]),
    "PLS": (0.65, 170, [("Kangar", 6.4414, 100.1986), ("Arau", 6.4297, 100.2699), ("Padang Besar", 6.6629, 100.3217)]),
    "SBH": (0.78, 200, [("Kota Kinabalu", 5.9804, 116.0735), ("Sandakan", 5.8394, 118.1172), ("Tawau", 4.2448, 117.8911), ("Keningau", 5.3378, 116.1602), ("Beaufort", 5.3473, 115.7455)]),
    "SWK": (0.88, 180, [("Kuching", 1.5535, 110.3593), ("Miri", 4.3995, 113.9914), ("Sibu", 2.2870, 111.8305), ("Bintulu", 3.1667, 113.0333), ("Sri Aman", 1.2370, 111.4621)]),
    "SGR": (0.92, 80, [("Shah Alam", 3.0733, 101.5185), ("Klang", 3.0449, 101.4456), ("Kajang", 2.9927, 101.7909), ("Subang Jaya", 3.0565, 101.5851), ("Rawang", 3.3213, 101.5767)]),
    "TRG": (1.10, 10, [("Kuala Terengganu", 5.3296, 103.1370), ("Kemaman", 4.2333, 103.4167), ("Dungun", 4.7566, 103.4160), ("Besut", 5.8300, 102.5500)]),
    "KUL": (0.95, 85, [("Kampung Baru", 3.1650, 101.7020), ("Cheras", 3.1060, 101.7270), ("Kepong", 3.2110, 101.6360), ("Bukit Bintang", 3.1466, 101.7110)]),
    "LBN": (0.60, 210, [("Victoria", 5.2831, 115.2308), ("Rancha-Rancha", 5.3020, 115.2380)]),
    "PJY": (0.55, 95, [("Presint 1", 2.9264, 101.6964), ("Presint 9", 2.9620, 101.6830), ("Presint 16", 2.9180, 101.6640)]),
}
SLOPE, MANNING_N = 0.001, 0.015
RANK = {"normal": 0, "watch": 1, "warning": 2, "danger": 3}


def _devices() -> dict[str, list[dict]]:
    """Fixed per-sensor properties (same every call)."""
    out = {}
    for code, (strength, delay, towns) in NETWORK.items():
        rows = []
        for i, (town, lat, lon) in enumerate(towns):
            rng = random.Random(f"{code}-{i}")
            depth = rng.choice([60, 75, 90, 100, 120])
            rows.append({
                "id": f"SIM-{code}-{i + 1:02d}", "town": town, "lat": lat, "lon": lon,
                "depth": float(depth), "width": float(rng.choice([60, 80, 100, 120, 150])),
                "amp": strength * rng.uniform(0.78, 1.12), "lag": delay + rng.uniform(0, 45),
                "phase": rng.uniform(0, 6.28),
            })
        out[code] = rows
    return out


DEVICES = _devices()


def _shape(scenario: str, t: float) -> float:
    """0..1 storm curve, same timing as the single-site simulator."""
    if scenario == "storm":
        rise, hold, fall, start = 420.0, 60.0, 240.0, 20.0
    elif scenario == "flash":
        rise, hold, fall, start = 90.0, 30.0, 120.0, 15.0
    else:
        return 0.0
    if t < start:
        return 0.0
    u = t - start
    sm = lambda x: (lambda y: y * y * (3 - 2 * y))(min(max(x, 0.0), 1.0))
    if u < rise:
        return sm(u / rise)
    if u < rise + hold:
        return 1.0
    if u < rise + hold + fall:
        return 1 - sm((u - rise - hold) / fall)
    return 0.0


def _level(d: dict, scenario: str, t: float) -> float:
    f = _shape(scenario, t - d["lag"])
    ripple = 0.015 * math.sin(t / 13.0 + d["phase"])
    return max(0.0, d["depth"] * (0.06 + ripple + 0.86 * min(d["amp"], 1.25) * f))


def _thresholds(d: dict) -> tuple[float, float, float]:
    return d["depth"] * 0.35, d["depth"] * 0.55, d["depth"] * 0.72


def _flow(d: dict, level: float) -> float:
    return an.manning_flow_lps(level, d["width"], SLOPE, MANNING_N)


def live(scenario: str, started: float) -> dict[str, list[dict]]:
    """Current reading of every simulated sensor, grouped by state."""
    t = time.time() - started
    out = {}
    for code, devs in DEVICES.items():
        rows = []
        for d in devs:
            lv = _level(d, scenario, t)
            rate = (lv - _level(d, scenario, t - 60)) / 1.0          # cm per minute
            watch, warning, danger = _thresholds(d)
            state = an.classify(lv, watch, warning, danger)
            eta = (danger - lv) / rate if rate > 0.05 and lv < danger else None
            eta = round(eta, 1) if eta is not None and eta <= 60 else None
            rain_p = {"storm": 85.0, "flash": 95.0}.get(scenario, 10.0) * min(1.0, d["amp"])
            rain_mm = {"storm": 9.0, "flash": 14.0}.get(scenario, 0.0) * d["amp"]
            risk, _ = an.risk_score(lv, max(rate, 0.0) / (d["depth"] / 8.0), danger, eta, rain_p, rain_mm)
            q = _flow(d, lv)
            full = d["depth"] * 0.9
            rows.append({
                "id": d["id"], "name": d["town"], "lat": d["lat"], "lon": d["lon"], "simulated": True,
                "level_cm": round(lv, 1), "state": state, "risk": risk, "flow_lps": round(q, 1),
                "capacity_pct": round(100 * lv / full, 1), "flow_capacity_pct": round(100 * q / max(_flow(d, full), 1e-6), 1),
                "eta_danger_min": eta, "rain_next3h_mm": round(rain_mm, 1), "danger_cm": round(danger, 1),
            })
        out[code] = rows
    return out


def hourly(code: str, scenario: str, started: float, hours: int = 24) -> list[dict]:
    """Mock 24 h history for one state: quiet nights, occasional afternoon storms
    (typical in Malaysia), and the running scenario in the current hour."""
    devs = DEVICES[code]
    strength = NETWORK[code][0]
    now = datetime.utcnow().replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    out = []
    for i in range(hours, 0, -1):
        a = now - timedelta(hours=i)
        local_h = (a.hour + 8) % 24
        rng = random.Random(f"{code}-{a.strftime('%Y%m%d%H')}")
        storm_day = random.Random(f"{code}-{a.strftime('%Y%m%d')}").random() < 0.35 + 0.35 * strength
        bump = 0.0
        if storm_day and 14 <= local_h <= 19:
            bump = strength * (0.55 - abs(local_h - 16.5) * 0.12) * rng.uniform(0.7, 1.15)
        level_max = level_sum = vol = 0.0
        alerts = 0
        for d in devs:
            frac = 0.06 + max(bump, 0.0) * d["amp"] / strength + rng.uniform(0, 0.03)
            if i == 1:                                            # the current hour follows the simulator
                frac = max(frac, _level(d, scenario, time.time() - started) / d["depth"])
            lv = d["depth"] * frac
            level_max = max(level_max, lv)
            level_sum += lv
            vol += _flow(d, lv * 0.8) * 3.6                       # m³ in one hour at ~80% of the peak level
            if lv >= _thresholds(d)[1]:
                alerts += 1
        span = min(1.0, (datetime.utcnow() - a).total_seconds() / 3600) if i == 1 else 1.0
        out.append({"t": a.strftime("%Y-%m-%dT%H:%M:%SZ"), "level_max": round(level_max, 2),
                    "level_avg": round(level_sum / len(devs), 2), "flow_avg_lps": 0.0,
                    "volume_m3": round(vol * span, 1), "alerts": alerts, "samples": len(devs)})
    return out
