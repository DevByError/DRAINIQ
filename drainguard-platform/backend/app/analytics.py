"""Water-level analytics: level from distance, flow estimate, spike detection,
short-horizon forecast with uncertainty, time-to-threshold and a 0-100 risk score.

Everything here is deliberately transparent (robust statistics, no black box) so it
can be explained in a demo and re-fitted when real flood data is available.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

SENSOR_MIN_CM = 2.0      # HC-SR04 cannot measure closer than ~2 cm
SENSOR_MAX_CM = 400.0    # ...or further than ~400 cm
BELOW_BOTTOM_TOL_CM = 6.0   # allow a little slack beyond the configured sensor height

STATUS_ORDER = ["normal", "watch", "warning", "danger"]


def level_from_distance(distance_cm: float | None, mount_height_cm: float) -> tuple[float | None, str]:
    """Return (level_cm, flag). Level is the water height above the channel bottom."""
    if distance_cm is None or distance_cm <= 0:
        return None, "no_echo"
    if distance_cm < SENSOR_MIN_CM or distance_cm > SENSOR_MAX_CM:
        return None, "out_of_range"
    if distance_cm > mount_height_cm + BELOW_BOTTOM_TOL_CM:
        return None, "below_bottom"      # reads farther than the channel bottom: bad echo or wrong sensor height
    return max(0.0, mount_height_cm - distance_cm), "ok"


def manning_flow_lps(level_cm: float, width_cm: float, slope: float, n: float) -> float:
    """Estimated discharge (litres/second) for a rectangular open channel (Manning).

    Q = (1/n) * A * R^(2/3) * sqrt(S). An estimate: it assumes uniform flow and the
    channel geometry configured for the site.
    """
    h = max(level_cm, 0.0) / 100.0
    b = width_cm / 100.0
    if h <= 0 or b <= 0 or n <= 0 or slope <= 0:
        return 0.0
    area = b * h
    perimeter = b + 2 * h
    r = area / perimeter
    q = (1.0 / n) * area * (r ** (2.0 / 3.0)) * math.sqrt(slope)
    return q * 1000.0


def is_spike(history_levels: list[float], new_level: float) -> bool:
    """Robust outlier test (median / MAD) against the last few good readings."""
    if len(history_levels) < 5:
        return False
    arr = np.asarray(history_levels[-8:], dtype=float)
    med = float(np.median(arr))
    mad = float(np.median(np.abs(arr - med)))
    tolerance = max(4.0 * 1.4826 * mad, 3.0)     # never flag moves smaller than 3 cm
    return abs(new_level - med) > tolerance


def theil_sen_slope(t: np.ndarray, y: np.ndarray) -> float:
    """Median of pairwise slopes - barely affected by outliers. t in minutes."""
    n = len(t)
    if n < 3:
        return 0.0
    if n > 60:                                    # thin out to keep it O(1) per call
        idx = np.linspace(0, n - 1, 60).astype(int)
        t, y = t[idx], y[idx]
        n = 60
    i, j = np.triu_indices(n, k=1)
    dt = t[j] - t[i]
    ok = dt > 1e-9
    if not ok.any():
        return 0.0
    return float(np.median((y[j][ok] - y[i][ok]) / dt[ok]))


@dataclass
class Forecast:
    rise_rate_cm_min: float
    horizon_min: list[float]
    median: list[float]
    low: list[float]
    high: list[float]
    sigma_cm: float
    eta_warning_min: float | None
    eta_warning_range: tuple[float | None, float | None]
    eta_danger_min: float | None
    eta_danger_range: tuple[float | None, float | None]
    confidence: float


def _first_crossing(horizon: list[float], values: list[float], threshold: float) -> float | None:
    for h, v in zip(horizon, values):
        if v >= threshold:
            return h
    return None


def forecast_level(
    t_min: np.ndarray,
    levels: np.ndarray,
    warning_cm: float,
    danger_cm: float,
    rain_mm_next_hours: float = 0.0,
    rain_gain_cm_per_mm: float = 0.6,
    horizon_total_min: float = 60.0,
    step_min: float = 2.0,
    floor_cm: float | None = None,
    max_level_cm: float | None = None,
) -> Forecast | None:
    """Damped-trend forecast fitted online on the most recent readings.

    * slope  = blend of a short (3 min) and a longer (10 min) Theil-Sen fit
    * damping so a rising drain does not extrapolate to infinity (tau = 25 min)
    * rain   = forecast rainfall adds a catchment term to the slope
    * band   = residual spread of the fit, widening with sqrt(horizon)
    """
    if len(levels) < 8:
        return None
    t_now = float(t_min[-1])
    short = t_min >= t_now - 3.0
    long_ = t_min >= t_now - 10.0
    s_short = theil_sen_slope(t_min[short], levels[short]) if short.sum() >= 5 else 0.0
    s_long = theil_sen_slope(t_min[long_], levels[long_])
    slope = 0.6 * s_short + 0.4 * s_long if short.sum() >= 5 else s_long

    # Level "now": robust average of the last few points (de-noised).
    level_now = float(np.median(levels[-5:]))

    # Residual noise around the long fit.
    fit_t = t_min[long_]
    fit_y = levels[long_]
    trend = np.median(fit_y - s_long * (fit_t - t_now))
    resid = fit_y - (trend + s_long * (fit_t - t_now))
    sigma = float(max(1.4826 * np.median(np.abs(resid - np.median(resid))), 0.15))

    rain_slope = (rain_mm_next_hours * rain_gain_cm_per_mm) / 60.0   # extra cm/min while it rains
    tau = 25.0 if slope >= 0 else 8.0          # recessions flatten out faster than rises
    floor = float(np.percentile(levels, 5)) if floor_cm is None else floor_cm   # recent baseline
    horizon: list[float] = []
    med: list[float] = []
    lo: list[float] = []
    hi: list[float] = []
    h = 0.0
    while h <= horizon_total_min + 1e-9:
        gain = (slope + rain_slope * 0.5) * tau * (1 - math.exp(-h / tau))
        m = max(floor if slope < 0 else 0.0, level_now + gain)
        spread = 1.28 * math.sqrt(sigma ** 2 + (0.25 * abs(slope) * h) ** 2 * 0.15 + (sigma ** 2) * h / 6.0)
        cap = max_level_cm if max_level_cm is not None else float("inf")   # the channel cannot hold more than this
        horizon.append(round(h, 1))
        med.append(round(min(m, cap), 2))
        lo.append(round(min(max(0.0, m - spread), cap), 2))
        hi.append(round(min(m + spread, cap), 2))
        h += step_min

    def eta(threshold: float):
        if level_now >= threshold:
            return 0.0, (0.0, 0.0)
        return (
            _first_crossing(horizon, med, threshold),
            (_first_crossing(horizon, hi, threshold), _first_crossing(horizon, lo, threshold)),
        )

    ew, ew_r = eta(warning_cm)
    ed, ed_r = eta(danger_cm)
    conf = float(np.clip(1.0 - sigma / max(abs(slope) * 10 + sigma, 1e-6), 0.1, 0.99)) if abs(slope) > 0.02 else 0.5
    return Forecast(
        rise_rate_cm_min=round(slope, 3),
        horizon_min=horizon,
        median=med,
        low=lo,
        high=hi,
        sigma_cm=round(sigma, 3),
        eta_warning_min=ew,
        eta_warning_range=ew_r,
        eta_danger_min=ed,
        eta_danger_range=ed_r,
        confidence=round(conf, 2),
    )


def classify(level_cm: float | None, watch: float, warning: float, danger: float) -> str:
    if level_cm is None:
        return "normal"
    if level_cm >= danger:
        return "danger"
    if level_cm >= warning:
        return "warning"
    if level_cm >= watch:
        return "watch"
    return "normal"


def risk_score(
    level_cm: float,
    rise_rate_cm_min: float,
    danger_cm: float,
    eta_danger_min: float | None,
    rain_probability: float = 0.0,
    rain_mm: float = 0.0,
) -> tuple[int, dict]:
    """0-100 composite. Components are returned so the UI can explain the number."""
    level_part = float(np.clip(level_cm / max(danger_cm, 1e-6), 0, 1.2)) * 55.0
    rate_part = float(np.clip(rise_rate_cm_min / 1.0, 0, 1)) * 20.0
    eta_part = 0.0
    if eta_danger_min is not None:
        eta_part = float(np.clip(1 - eta_danger_min / 60.0, 0, 1)) * 15.0
    rain_part = float(np.clip(rain_probability / 100.0 * 0.5 + min(rain_mm, 10) / 10.0 * 0.5, 0, 1)) * 10.0
    total = int(round(min(100.0, level_part + rate_part + eta_part + rain_part)))
    return total, {
        "level": round(level_part, 1),
        "rise_rate": round(rate_part, 1),
        "eta": round(eta_part, 1),
        "rain": round(rain_part, 1),
    }


def bucketize(ts: list[float], values: list[float | None], seconds: int) -> list[dict]:
    """Aggregate into fixed buckets: mean / min / max (None values ignored)."""
    out: dict[int, list[float]] = {}
    for t, v in zip(ts, values):
        if v is None:
            continue
        out.setdefault(int(t // seconds), []).append(v)
    rows = []
    for k in sorted(out):
        arr = out[k]
        rows.append({"t": k * seconds + seconds / 2, "mean": float(np.mean(arr)), "min": float(np.min(arr)), "max": float(np.max(arr))})
    return rows
