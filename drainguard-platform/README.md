# DrainGuard AI platform

Live flood monitoring: Arduino sensor -> laptop bridge -> FastAPI + MySQL -> Next.js dashboard
(live level, estimated flow, forecast with time-to-threshold, rain outlook, device health, alerts).

```
Arduino (HC-SR04) --USB--> bridge/bridge.py --HTTPS--> backend (FastAPI + MySQL) <--- frontend (Next.js)
                                                          |--> Telegram / Email / WhatsApp alerts
                                                          |--> Open-Meteo rain forecast (free)
```

## Run it on your laptop (no Docker)
```bash
# 1. API (SQLite is used automatically)
cd backend && pip install -r requirements.txt && uvicorn app.main:app --port 8000
# 2. Dashboard
cd frontend && npm install && npm run dev        # http://localhost:3000
# 3. No hardware yet? In the dashboard open "Tools and settings" -> Start simulator
# 4. With hardware: upload code/drainguard_firmware, close the Serial Monitor, then
cd bridge && pip install -r requirements.txt
python bridge.py --port COM13 --server http://localhost:3000 --key demo-key --device DG-01
```

## Deploy on a VPS (Ubuntu + Docker)
1. Point a domain's A record at the VPS. Open ports 80 and 443.
2. `git clone` / copy this folder to the VPS, then `cp .env.example .env` and edit it
   (DOMAIN, passwords, DEVICE_KEY, optional alert channels).
3. `docker compose up -d --build`  -> https://YOUR-DOMAIN (certificate is automatic).
4. On the demo laptop: `python bridge.py --port COMx --server https://YOUR-DOMAIN --key <DEVICE_KEY> --device DG-01`

Adding more devices later: give each Arduino bridge a different `--device` id (DG-02, DG-03...).
They appear in the Devices table automatically.

## How the numbers are produced
- Water level = sensor height above channel bottom - measured distance (set both in Tools and settings).
- Flow (L/s) = Manning equation for a rectangular channel from level, width, slope and roughness. An estimate.
- Forecast = robust (Theil-Sen) trend of the last 3 and 10 minutes, damped, capped at the channel height,
  widened by sensor noise and nudged by the rain outlook. Time-to-threshold is where the forecast (and its
  likely range) crosses the warning / danger marks.
- Risk score (0-100) = level vs danger mark (55) + rise rate (20) + time-to-danger (15) + rain (10).
- Sensor faults: lost echo, out-of-range and sudden spikes are flagged and excluded from the forecast.

## Security notes
- The dashboard is read-only public by default (good for a demo). Settings and the simulator are open too,
  so for anything beyond a demo put the site behind a login (e.g. Caddy `basic_auth`) or add auth to the API.
- Devices must send the `X-Device-Key` header. Use a long random DEVICE_KEY.
