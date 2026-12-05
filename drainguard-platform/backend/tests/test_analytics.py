import numpy as np
from app import analytics as an


def test_level_and_flags():
    assert an.level_from_distance(30, 40) == (10, "ok")
    assert an.level_from_distance(None, 40)[1] == "no_echo"
    assert an.level_from_distance(1, 40)[1] == "out_of_range"


def test_manning_monotonic():
    a = an.manning_flow_lps(5, 30, 0.005, 0.012)
    b = an.manning_flow_lps(15, 30, 0.005, 0.012)
    assert 0 < a < b


def test_spike():
    assert an.is_spike([5, 5.1, 5, 5.2, 5, 5.1], 20)
    assert not an.is_spike([5, 5.1, 5, 5.2, 5, 5.1], 5.6)


def test_forecast_rising():
    t = np.arange(-6, 0, 0.0333)
    y = 8 + 1.5 * (t + 6)            # 1.5 cm/min rise
    fc = an.forecast_level(t, y, 18, 25)
    assert fc and fc.rise_rate_cm_min > 1.0
    assert fc.eta_warning_min is not None and fc.eta_warning_min < 15
    assert fc.eta_danger_min is None or fc.eta_danger_min > fc.eta_warning_min


def test_forecast_flat():
    t = np.arange(-6, 0, 0.0333)
    y = np.full_like(t, 5.0)
    fc = an.forecast_level(t, y, 18, 25)
    assert fc and abs(fc.rise_rate_cm_min) < 0.05 and fc.eta_warning_min is None


def test_recession_levels_off():
    t = np.arange(-8, 0, 0.0333)
    y = np.maximum(4.0, 20 - 2.0 * (t + 8))      # falls fast then reaches baseline 4
    fc = an.forecast_level(t, y, 18, 25)
    assert fc and min(fc.median) >= 3.9


def test_below_bottom_is_a_fault():
    assert an.level_from_distance(61.0, 40.0)[1] == "below_bottom"
    assert an.level_from_distance(44.0, 40.0)[1] == "ok"        # small slack allowed
