"""Alert delivery. Telegram and e-mail are free; WhatsApp uses the CallMeBot
test gateway (free, unofficial) - swap for the WhatsApp Business API in production."""
from __future__ import annotations

import smtplib
from email.message import EmailMessage
from urllib.parse import quote

import httpx

from . import config


def configured_channels() -> dict[str, bool]:
    return {
        "telegram": bool(config.TELEGRAM_BOT_TOKEN and config.TELEGRAM_CHAT_ID),
        "email": bool(config.SMTP_HOST and config.SMTP_USER and config.SMTP_PASSWORD and config.ALERT_EMAIL_TO),
        "whatsapp": bool(config.WHATSAPP_PHONE and config.WHATSAPP_APIKEY),
    }


def _telegram(text: str) -> None:
    httpx.post(
        f"https://api.telegram.org/bot{config.TELEGRAM_BOT_TOKEN}/sendMessage",
        json={"chat_id": config.TELEGRAM_CHAT_ID, "text": text},
        timeout=10,
    ).raise_for_status()


def _email(subject: str, text: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = config.SMTP_FROM
    msg["To"] = config.ALERT_EMAIL_TO
    msg.set_content(text)
    with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as s:
        s.starttls()
        s.login(config.SMTP_USER, config.SMTP_PASSWORD)
        s.send_message(msg)


def _whatsapp(text: str) -> None:
    httpx.get(
        f"https://api.callmebot.com/whatsapp.php?phone={quote(config.WHATSAPP_PHONE)}"
        f"&text={quote(text)}&apikey={quote(config.WHATSAPP_APIKEY)}",
        timeout=15,
    ).raise_for_status()


def send_all(subject: str, text: str) -> dict[str, str]:
    """Send on every configured channel. Returns {channel: 'sent' | error text}."""
    ch = configured_channels()
    result: dict[str, str] = {}
    for name, fn in (("telegram", lambda: _telegram(f"{subject}\n{text}")),
                     ("email", lambda: _email(subject, text)),
                     ("whatsapp", lambda: _whatsapp(f"{subject}\n{text}"))):
        if not ch[name]:
            result[name] = "not configured"
            continue
        try:
            fn()
            result[name] = "sent"
        except Exception as exc:                      # never let a channel crash ingestion
            result[name] = f"failed: {exc.__class__.__name__}"
    return result
