from datetime import datetime, timedelta

from app import service

T0 = datetime(2026, 1, 1, 12, 0, 0)


def run(distances, mount=40.0, max_rise=12.0, step=2.0, guard=True):
    """Feed raw distances through judge() the way ingest() does; return the flags."""
    recent, flags, ref = [], [], None
    for i, d in enumerate(distances):
        ts = T0 + timedelta(seconds=i * step)
        lv, fl, sm = service.judge(d, mount, recent, ref, ts, max_rise, guard)
        flags.append(fl)
        if lv is not None:
            recent.insert(0, (lv, fl, sm, ts)); del recent[8:]
        if fl == "ok" and sm is not None:
            ref = (lv, sm, ts)
    return flags


def test_steady_water_is_ok():
    assert set(run([30.0, 30.2, 29.9, 30.1, 30.0, 29.8, 30.1])) == {"ok"}


def test_slow_rise_is_accepted():
    # 1 cm every 2 s = 30 cm/min is too fast for the 12 cm/min limit...
    flags = run([35, 34.8, 34.6, 34.4, 34.2, 34.0, 33.8, 33.6])   # 0.2 cm / 2 s = 6 cm/min
    assert set(flags) == {"ok"}


def test_hand_over_sensor_is_obstruction_not_water():
    flags = run([30.0] * 6 + [8.0] * 10 + [30.0] * 4)             # 22 cm jump in one reading, then back
    assert flags[6:12] == ["obstruction"] * 6
    assert flags[-1] == "ok"                                      # water level returns once the hand leaves


def test_long_block_is_eventually_trusted_only_if_physically_possible():
    flags = run([30.0] * 5 + [8.0] * 60)                          # 22 cm needs (22-2)/12*60 = 100 s
    assert flags[5] == "obstruction" and flags[30] == "obstruction"
    assert flags[-1] != "obstruction"                             # after >100 s it is physically possible


def test_guard_off_accepts_fast_changes():
    flags = run([30.0] * 6 + [8.0] * 6, guard=False)
    assert "obstruction" not in flags
