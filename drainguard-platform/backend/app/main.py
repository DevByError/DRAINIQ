from __future__ import annotations

import math
from datetime import datetime
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import analytics as an
from . import config, notify, regions, service, simulator
from .db import Base, SessionLocal, engine, get_db
from .models import Alert, Device, Reading, Site, utcnow


def _migrate() -> None:
    """Tiny forward-only migration: add columns introduced after first deploy."""
    from sqlalchemy import inspect, text
    cols = {c["name"] for c in inspect(engine).get_columns("readings")}
    site_cols = {c["name"] for c in inspect(engine).get_columns("sites")}
    with engine.begin() as conn:
        if "object_guard" not in site_cols:
            conn.execute(text("ALTER TABLE sites ADD COLUMN object_guard BOOLEAN NOT NULL DEFAULT 0"))
        if "max_rise_cm_min" not in site_cols:
            conn.execute(text("ALTER TABLE sites ADD COLUMN max_rise_cm_min FLOAT NOT NULL DEFAULT 12"))
        if "smooth_cm" not in cols:
            conn.execute(text("ALTER TABLE readings ADD COLUMN smooth_cm FLOAT NULL"))
            conn.execute(text("UPDATE readings SET smooth_cm = level_cm WHERE flag = 'ok'"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    _migrate()
    with SessionLocal() as db:
        if not db.scalars(select(Site).limit(1)).first():
            db.add(Site(**config.DEFAULT_SITE))
            db.commit()
    yield
    simulator.stop()


app = FastAPI(title="DRAINIQ API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


# --------------------------------------------------------------------- schemas
class IngestIn(BaseModel):
    device_id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_\-]+$")
    distance_cm: float | None = None


class SiteIn(BaseModel):
    name: str
    region: str
    lat: float
    lon: float
    mount_height_cm: float = Field(gt=0)
    channel_width_cm: float = Field(gt=0)
    channel_slope: float = Field(gt=0)
    manning_n: float = Field(gt=0)
    thr_watch_cm: float = Field(gt=0)
    thr_warning_cm: float = Field(gt=0)
    thr_danger_cm: float = Field(gt=0)
    max_rise_cm_min: float = Field(default=12.0, gt=0)
    object_guard: bool = False


class SimIn(BaseModel):
    scenario: str = "storm"
    extra_devices: bool = False


# ------------------------------------------------------------------------ API
@app.get("/api/health")
def health():
    return {"ok": True, "time": service.iso(utcnow())}


@app.post("/api/ingest")
def ingest(body: IngestIn, x_device_key: str = Header(default=""), db: Session = Depends(get_db)):
    if x_device_key != config.DEVICE_KEY:
        raise HTTPException(401, "Invalid device key")
    r = service.ingest(db, body.device_id, body.distance_cm)
    site = service.get_site(db)
    state = an.classify(r.smooth_cm, site.thr_watch_cm, site.thr_warning_cm, site.thr_danger_cm) if r.smooth_cm is not None else None
    return {"ok": True, "level_cm": r.level_cm, "flag": r.flag, "state": state}


@app.get("/api/overview")
def overview(device: str | None = None, db: Session = Depends(get_db)):
    return service.site_overview(db, service.get_site(db), device)


RANGES = {"5m": 5, "30m": 30, "1h": 60, "6h": 360, "24h": 1440}


@app.get("/api/readings")
def readings(device: str, range: str = "30m", db: Session = Depends(get_db)):
    if range not in RANGES:
        raise HTTPException(400, f"range must be one of {list(RANGES)}")
    minutes = RANGES[range]
    site = service.get_site(db)
    now = utcnow()
    rows = db.execute(
        select(Reading.ts, Reading.smooth_cm, Reading.distance_cm, Reading.flag)
        .where(Reading.device_id == device, Reading.ts >= now - timedelta(minutes=minutes)).order_by(Reading.ts)
    ).all()
    ok = [r for r in rows if r.flag == "ok" and r.smooth_cm is not None]
    bucket = max(2, math.ceil(minutes * 60 / 360))
    ts = [service.epoch(r.ts) for r in ok]
    lv = an.bucketize(ts, [r.smooth_cm for r in ok], bucket)
    ds = {round(b["t"]): b for b in an.bucketize(ts, [r.smooth_cm for r in ok], bucket)}
    points = []
    for b in lv:
        d = ds.get(round(b["t"]), {})
        points.append({
            "t": service.iso(datetime.utcfromtimestamp(b["t"])),
            "level": round(b["mean"], 2), "level_min": round(b["min"], 2), "level_max": round(b["max"], 2),
            "flow": round(an.manning_flow_lps(b["mean"], site.channel_width_cm, site.channel_slope, site.manning_n), 2),
            "distance": None,
        })
    return {"device": device, "range": range, "bucket_s": bucket, "points": points,
            "faults": sum(1 for r in rows if r.flag != "ok"), "total": len(rows)}


@app.get("/api/regions")
def regions_summary(db: Session = Depends(get_db)):
    """Malaysia view: one row per state. States without a DRAINIQ site are all zeros."""
    return regions.summary(db)


@app.get("/api/forecast")
def forecast(device: str, db: Session = Depends(get_db)):
    return service.forecast_for(db, service.get_site(db), device)


@app.get("/api/alerts")
def alerts(active: bool | None = None, limit: int = 40, db: Session = Depends(get_db)):
    q = select(Alert).order_by(Alert.updated_at.desc()).limit(limit)
    if active is not None:
        q = select(Alert).where(Alert.active == active).order_by(Alert.updated_at.desc()).limit(limit)
    return [{
        "id": a.id, "device_id": a.device_id, "kind": a.kind, "severity": a.severity, "title": a.title,
        "message": a.message, "created_at": service.iso(a.created_at), "updated_at": service.iso(a.updated_at),
        "eta_at": service.iso(a.eta_at), "active": a.active, "acknowledged": a.acknowledged,
        "resolved_at": service.iso(a.resolved_at),
    } for a in db.scalars(q).all()]


@app.post("/api/alerts/{alert_id}/ack")
def ack(alert_id: int, db: Session = Depends(get_db)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(404, "Alert not found")
    a.acknowledged = True
    db.commit()
    return {"ok": True}


@app.get("/api/site")
def get_site(db: Session = Depends(get_db)):
    return service.site_dict(service.get_site(db))


@app.put("/api/site")
def put_site(body: SiteIn, db: Session = Depends(get_db)):
    if not (body.thr_watch_cm < body.thr_warning_cm < body.thr_danger_cm):
        raise HTTPException(422, "Thresholds must increase: watch < warning < danger")
    s = service.get_site(db)
    changed = (abs(s.mount_height_cm - body.mount_height_cm) > 1e-9 or s.object_guard != body.object_guard
               or abs(s.max_rise_cm_min - body.max_rise_cm_min) > 1e-9)
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    db.commit()
    if changed:
        service.recompute(db, s)
    return service.site_dict(s)


@app.post("/api/site/calibrate")
def calibrate(device: str, db: Session = Depends(get_db)):
    """Use what the sensor reads right now as the empty-channel height (distance to the bottom)."""
    rows = db.execute(
        select(Reading.distance_cm).where(Reading.device_id == device, Reading.distance_cm.is_not(None))
        .order_by(Reading.ts.desc()).limit(15)
    ).all()
    vals = [r[0] for r in rows if an.SENSOR_MIN_CM <= r[0] <= an.SENSOR_MAX_CM]
    if len(vals) < 5:
        raise HTTPException(422, "The sensor has no usable readings right now. Aim it at a surface and try again.")
    spread = max(vals) - min(vals)
    if spread > 8:
        raise HTTPException(422, f"Readings are jumping around ({min(vals):.0f}–{max(vals):.0f} cm). Hold the sensor steady and try again.")
    s = service.get_site(db)
    s.mount_height_cm = round(float(sorted(vals)[len(vals) // 2]), 1)
    db.commit()
    service.recompute(db, s)
    return service.site_dict(s)


@app.get("/api/notify/status")
def notify_status():
    return notify.configured_channels()


@app.post("/api/notify/test")
def notify_test():
    return notify.send_all("[DRAINIQ] Test alert", "This is a test message from the DRAINIQ dashboard.")


@app.get("/api/simulator")
def sim_status():
    return simulator.status()


@app.post("/api/simulator/start")
async def sim_start(body: SimIn):
    if body.scenario not in simulator.SCENARIOS:
        raise HTTPException(400, f"scenario must be one of {list(simulator.SCENARIOS)}")
    simulator.start(body.scenario, body.extra_devices)
    return simulator.status()


@app.post("/api/simulator/stop")
async def sim_stop():
    simulator.stop()
    return simulator.status()
