"""Runtime configuration. Everything comes from environment variables so the same
image runs on a laptop (SQLite) and on the VPS (MySQL)."""
import os
from pathlib import Path


def _load_dotenv() -> None:
    """Read backend/.env (KEY=value lines) so local runs need no shell exports.
    Real environment variables always win. In Docker the variables come from compose."""
    f = Path(__file__).resolve().parent.parent / ".env"
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


DATABASE_URL = _env("DATABASE_URL", "sqlite:///./drainguard.db")
DEVICE_KEY = _env("DEVICE_KEY", "demo-key")          # shared secret used by the laptop bridge
CORS_ORIGINS = [o.strip() for o in _env("CORS_ORIGINS", "*").split(",") if o.strip()]

# Notification channels (all optional - a channel is "configured" when its variables are set)
TELEGRAM_BOT_TOKEN = _env("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHAT_ID = _env("TELEGRAM_CHAT_ID")
SMTP_HOST = _env("SMTP_HOST")
SMTP_PORT = int(_env("SMTP_PORT", "587"))
SMTP_USER = _env("SMTP_USER")
SMTP_PASSWORD = _env("SMTP_PASSWORD") or _env("SMTP_PASS")          # both spellings accepted
SMTP_FROM = _env("SMTP_FROM") or _env("MAIL_FROM") or SMTP_USER       # "Name <address>" is fine
ALERT_EMAIL_TO = _env("ALERT_EMAIL_TO")                # comma separated
WHATSAPP_PHONE = _env("WHATSAPP_PHONE")                # CallMeBot: international format, e.g. 60123456789
WHATSAPP_APIKEY = _env("WHATSAPP_APIKEY")
PUBLIC_URL = _env("PUBLIC_URL", "http://localhost:3000")

# Default demo site (editable later in the dashboard settings)
DEFAULT_SITE = {
    "name": _env("SITE_NAME", "Taman Demo Drain 01"),
    "region": _env("SITE_REGION", "Petaling Jaya, Selangor"),
    "lat": float(_env("SITE_LAT", "3.1073")),
    "lon": float(_env("SITE_LON", "101.6067")),
    # Demo-scale geometry. Sensor sits 40 cm above the channel bottom.
    "mount_height_cm": 40.0,
    "channel_width_cm": 30.0,
    "channel_slope": 0.005,
    "manning_n": 0.012,
    "thr_watch_cm": 10.0,
    "thr_warning_cm": 18.0,
    "thr_danger_cm": 25.0,
    "max_rise_cm_min": 12.0,
    "object_guard": False,
}
