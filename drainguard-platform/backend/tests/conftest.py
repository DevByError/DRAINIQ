import os
import pathlib

# Tests use a throwaway database and never send real notifications.
_db = pathlib.Path(__file__).parent / "_test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_db.as_posix()}"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["SMTP_HOST"] = ""
os.environ["WHATSAPP_APIKEY"] = ""

import pytest


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    from app import service
    monkeypatch.setattr(service, "_notify_async", lambda *a, **k: None)
    monkeypatch.setattr(service, "rain_outlook", lambda lat, lon: {"available": False, "hours": [], "next3h_mm": 0.0, "next3h_max_prob": 0.0})
    yield


def pytest_sessionfinish(session, exitstatus):
    try:
        _db.unlink()
    except OSError:
        pass
