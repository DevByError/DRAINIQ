from datetime import timedelta

import pytest
from sqlalchemy import delete

from app import config, service
from app.db import Base, SessionLocal, engine
from app.models import Alert, Device, Reading, Site, utcnow


GUARD = {"on": True}


@pytest.fixture()
def db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as s:
        s.add(Site(**{**config.DEFAULT_SITE, "object_guard": GUARD["on"]}))
        s.commit()
        service._last_eval.clear()
        yield s


def feed(db, distances, step=2.0):
    """Ingest distances ending 'now', one every `step` seconds, evaluating alerts as we go."""
    now = utcnow()
    n = len(distances)
    for i, d in enumerate(distances):
        service._last_eval.clear()
        service.ingest(db, "DG-01", d, ts=now - timedelta(seconds=(n - i) * step))


def alerts(db, kind=None):
    from sqlalchemy import select
    q = select(Alert).where(Alert.active == True)  # noqa: E712
    out = db.scalars(q).all()
    return [a for a in out if kind is None or a.kind == kind]


def test_hand_over_sensor_raises_no_flood_alert(db):
    feed(db, [35.0] * 40 + [8.0] * 10)            # 5 cm of water, then a hand ~8 cm from the sensor for 20 s
    assert not alerts(db, "level") and not alerts(db, "forecast")
    flags = [r.flag for r in db.query(Reading).order_by(Reading.ts)]
    assert flags[-10:].count("obstruction") >= 8


def test_real_sustained_rise_raises_alert(db):
    feed(db, [35.0 - 0.2 * i for i in range(90)])  # 5 -> 23 cm at 6 cm/min: physically plausible
    kinds = {a.kind for a in alerts(db)}
    assert "level" in kinds                        # warning mark (18 cm) exceeded for > 20 s
    assert db.query(Reading).filter(Reading.flag == "obstruction").count() == 0


def test_blocked_sensor_shows_info_not_flood(db):
    feed(db, [35.0] * 40 + [8.0] * 30)
    dev = alerts(db, "device")
    assert dev and dev[0].severity == "info" and "object" in dev[0].title


def test_guard_off_alerts_react_fast_and_nothing_is_flagged(db):
    db.query(Site).update({"object_guard": False}); db.commit()
    feed(db, [35.0] * 20 + [8.0] * 14)            # pour in fast: +27 cm in one reading, held 28 s
    assert db.query(Reading).filter(Reading.flag == "obstruction").count() == 0
    assert any(a.kind == "level" for a in alerts(db))
