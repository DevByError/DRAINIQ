from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.utcnow()


class Site(Base):
    __tablename__ = "sites"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    region: Mapped[str] = mapped_column(String(120))
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    mount_height_cm: Mapped[float] = mapped_column(Float)
    channel_width_cm: Mapped[float] = mapped_column(Float)
    channel_slope: Mapped[float] = mapped_column(Float)
    manning_n: Mapped[float] = mapped_column(Float)
    thr_watch_cm: Mapped[float] = mapped_column(Float)
    thr_warning_cm: Mapped[float] = mapped_column(Float)
    thr_danger_cm: Mapped[float] = mapped_column(Float)
    max_rise_cm_min: Mapped[float] = mapped_column(Float, default=12.0)   # fastest believable level change
    object_guard: Mapped[bool] = mapped_column(Boolean, default=False)    # protection against objects in front of the sensor


class Device(Base):
    __tablename__ = "devices"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id"))
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(40), default="HC-SR04 level sensor")
    simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Reading(Base):
    __tablename__ = "readings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(String(40), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    distance_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    level_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    smooth_cm: Mapped[float | None] = mapped_column(Float, nullable=True)   # median + easing, what the UI shows
    flag: Mapped[str] = mapped_column(String(20), default="ok")   # ok | no_echo | out_of_range | spike

    __table_args__ = (Index("ix_readings_device_ts", "device_id", "ts"),)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(String(40), index=True)
    kind: Mapped[str] = mapped_column(String(20))          # level | forecast | device
    severity: Mapped[str] = mapped_column(String(20))      # watch | warning | danger | info
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    eta_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    notified_severity: Mapped[str | None] = mapped_column(String(20), nullable=True)
