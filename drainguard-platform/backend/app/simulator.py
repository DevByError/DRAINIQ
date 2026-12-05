"""Built-in scenario simulator so the demo works without hardware (and as a backup
if the sensor misbehaves on the day). Writes through the same ingest path as real data."""
from __future__ import annotations

import asyncio
import math
import random
import time

from .db import SessionLocal
from . import service
from .models import Device, Site
from sqlalchemy import select

SCENARIOS = {
    "calm": "Dry weather, small ripples",
    "storm": "Steady storm: level climbs for ~7 min, holds, then recedes",
    "flash": "Flash flood: rapid rise in ~90 s",
}


class SimState:
    task: asyncio.Task | None = None
    scenario: str = "calm"
    extra: bool = False
    started: float = 0.0


state = SimState()


def _smooth(x: float) -> float:
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def level_at(scenario: str, t: float, lag: float = 0.0, amp: float = 1.0) -> float:
    t = t - lag
    base = 4.0 + 0.5 * math.sin(t / 17.0) + random.gauss(0, 0.12)
    if scenario == "storm":
        rise, hold, fall, start = 420.0, 60.0, 240.0, 20.0
        peak = 27.0
    elif scenario == "flash":
        rise, hold, fall, start = 90.0, 30.0, 120.0, 15.0
        peak = 31.0
    else:
        return max(0.0, base)
    if t < start:
        return base
    u = t - start
    if u < rise:
        f = _smooth(u / rise)
    elif u < rise + hold:
        f = 1.0
    elif u < rise + hold + fall:
        f = 1 - _smooth((u - rise - hold) / fall)
    else:
        f = 0.0
    return max(0.0, base + (peak * amp - 4.0) * f)


def _tick() -> None:
    t = time.time() - state.started
    with SessionLocal() as db:
        site = db.scalars(select(Site).limit(1)).one()
        plan = [("SIM-01", 0.0, 1.0)]
        if state.extra:
            plan += [("SIM-02", 35.0, 0.8), ("SIM-03", 0.0, 0.35)]
        for dev_id, lag, amp in plan:
            level = level_at(state.scenario, t, lag, amp)
            dist = site.mount_height_cm - level + random.gauss(0, 0.25)
            if random.random() < 0.008:          # occasional lost echo, like a real HC-SR04
                dist = None
            if not db.get(Device, dev_id):
                service.ensure_device(db, dev_id, site, simulated=True, name=f"Simulated sensor {dev_id[-2:]}")
                db.commit()
            service.ingest(db, dev_id, dist, simulated=True)


async def _run() -> None:
    while True:
        await asyncio.to_thread(_tick)
        await asyncio.sleep(2.0)


def start(scenario: str, extra: bool) -> None:  # must be called from the event loop
    stop()
    state.scenario, state.extra, state.started = scenario, extra, time.time()
    state.task = asyncio.get_running_loop().create_task(_run())


def stop() -> None:
    if state.task and not state.task.done():
        state.task.cancel()
    state.task = None


def status() -> dict:
    running = bool(state.task and not state.task.done())
    return {"running": running, "scenario": state.scenario, "extra_devices": state.extra,
            "elapsed_s": round(time.time() - state.started) if running else 0, "scenarios": SCENARIOS}
