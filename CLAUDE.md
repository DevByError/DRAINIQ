# DRAINIQ (formerly DrainGuard AI) - project notes (keep this file updated after EVERY change)

Arduino Uno project on a full-size breadboard. Goal: build/verify the wiring, then run code.

## Rules for Claude
- After any change to the wiring, diagram or code, update this file (Layout, Pinout and Change log).
- When editing the diagram, change only what the user asks; keep everything else identical.
- Diagram files: `drainguard_big_breadboard.svg` (+ `.jpg` copy). `*_old.svg` is the backup. `code/tools/gen_breadboard_svg.py` regenerates it (paths inside point to the old scratchpad - fix `open(...)` path before use).
- Do not claim a hole is verified from blurry photos; say what could not be confirmed.

## How the diagram maps to the real board
Photos show the board vertical (rows 1-63 top to bottom). The SVG is horizontal: photo row N = column N in the SVG (1 left, 63 right).
Holes are named letter+number (e.g. `j62`). Holes a-e of one number are joined; f-j of one number are joined. Use the rails next to a-e; the LCD covers the other rails.

## Layout (current, user confirmed wired)
- LCD1602 in row j: pin n at column 63-n (pin 1 VSS = j62 ... pin 16 K = j47)
- HC-SR04 pins: e5 GND, e6 ECHO, e7 TRIG, e8 VCC (wires in row a)
- LEDs (220 ohm in row a, Arduino wire in row b): red c13/c14 (a9-a13), yellow c19/c20 (a15-a19), green c25/c26 (a21-a25); GND wires b14, b20, b26
- Active buzzer: + c31, - c34 (a31 -> D8, a34 -> GND)
- 10K pot (B103): pin1 f27, pin2 wiper j28, pin3 f29. g27 -> 5V, g29 -> GND, wiper jumper f28 -> f60 (LCD V0)

## Pinout
| Part | Arduino |
|---|---|
| LCD RS / E | D12 / D11 |
| LCD D4 / D5 / D6 / D7 | D5 / D4 / D3 / D2 |
| LCD VSS, RW, K | GND |
| LCD VDD, A | 5V |
| LCD V0 | pot wiper |
| HC-SR04 TRIG / ECHO | D9 / D10 |
| Buzzer + | D8 |
| LED red / yellow / green | D13 / D6 / D7 |

## Code
- `code/drainguard_selftest/drainguard_selftest.ino` - checks the parts: LCD text, each LED, buzzer, and the sensor (reports OK/FAIL by itself); then live distance mode. LCD/LEDs/buzzer/pot are confirmed by looking/listening; only the sensor is verified electrically. Needs the built-in `LiquidCrystal` library. Serial Monitor 9600 baud.

## Platform (E:\GTA6\drainguard-platform)
Live flood-monitoring system for the demo. See its README.md for run/deploy steps.
- `backend/` FastAPI + SQLAlchemy (MySQL on the VPS, SQLite for local dev). `app/analytics.py` = level, Manning flow, spike filter, damped Theil-Sen forecast with range, risk score. `service.py` = ingest + alert engine. `simulator.py` = demo scenarios (calm / storm / flash). `notify.py` = Telegram / email / WhatsApp (CallMeBot). `weather.py` = Open-Meteo rain outlook. Tests: `python -m pytest backend/tests`.
- `frontend/` Next.js 15 + Recharts. One public page (single site). `/api/*` is proxied to the backend (BACKEND_URL). Look: bento grid of white rounded cards, Inter font, muted palette A (slate/amber/periwinkle). Design tokens in `app/globals.css` (:root), chart defaults (axes, grid, tooltip, sparkline) in `lib/theme.tsx` - change style there, not per chart.
- `bridge/bridge.py` laptop script: reads Arduino serial lines `D,23.4` and POSTs them to `/api/ingest` with header `X-Device-Key`.
- `code/drainguard_firmware/` Arduino sketch that prints `D,<cm>` every ~2 s (LCD/LEDs/buzzer bands match dashboard thresholds).
- Deploy: `docker-compose.yml` (mysql, backend, frontend, caddy HTTPS) + `.env.example`.
- Demo site config (editable in the dashboard): sensor 40 cm above channel bottom, channel 30 cm wide; watch 10 / warning 18 / danger 25 cm of water. Default site "Taman Demo Drain 01, Petaling Jaya" (user may pick another name).
- Open questions/decisions: how to derive flow for the real site (options A-D discussed: level only / level + channel shape (current) / + rain (current) / two sensors); WhatsApp is the free CallMeBot test gateway, not the official API.

## Status and how to run (updated 2026-12-05)
- Real device only (no mock data). Arduino on COM13 runs `code/drainguard_firmware`; bridge: `cd drainguard-platform/bridge && python bridge.py --port COM13 --server http://localhost:3000 --key demo-key --device DG-01` (Arduino Serial Monitor must be closed).
- Start API: `cd drainguard-platform/backend && python -m uvicorn app.main:app --port 8000`. Start dashboard: `cd drainguard-platform/frontend && npm run build && npm run start` (http://localhost:3000).
- Secrets live in `drainguard-platform/backend/.env` (never print or commit). Email works. Telegram needs the numeric chat id (user must press Start on the bot, then read getUpdates). WhatsApp not set up.
- Sensor quality: readings beyond the channel bottom are faults. Use Tools -> "Set sensor height from current reading" after mounting the sensor for real, then set watch/warning/danger from the real tray depth. Do not calibrate to a ceiling just to raise the quality number.
- Memory notes for Claude are in the user's Claude memory folder (drainguard-platform, user-working-style).

## VPS deployment (live since 2026-12-06)
- URL: https://175.145.235.188 (no domain; Let's Encrypt 6-day IP certificate, Caddy renews it automatically). SSH: `ssh -p 2127 root@175.145.235.188` (password login; user types it). Claude cannot type into terminals: give the user PowerShell commands, logs come back via `scp ... E:\GTA6\deploy-logs\` (gitignored).
- Shared server (AlmaLinux 9, no Docker). Other projects run in pm2 on ports 3000, 3001, 3005, 5000 and use the host MySQL 8 (3306) - never stop/restart/edit them.
- DrainGuard runs natively: code in /opt/drainguard (git clone of the public repo); pm2 apps `drainguard-api` (uvicorn, 127.0.0.1:8110, Python 3.12 venv in backend/venv) and `drainguard-web` (Next standalone, 127.0.0.1:8080). Caddy (/etc/caddy/Caddyfile) is the only thing on 80/443 and proxies to 8080. The Caddyfile needs the global `default_sni 175.145.235.188` (browsers send no SNI for IPs and the server is behind NAT; without it: ERR_SSL_PROTOCOL_ERROR). Confirmed working in the user's browser 2026-12-06. firewalld: http+https services added.
- Database: host MySQL, database `drainguard`, user `drainguard` (only this database; password in the production env). Tables are created by the backend at start.
- Production settings: laptop `drainguard-platform/.env` and `deploy-logs/drainguard.env` (identical, gitignored); on the server /root/drainguard.env, /opt/drainguard/drainguard-platform/.env and backend/.env (600). The MySQL root password is NOT stored anywhere by us.
- Redeploy after pushing code: upload + run `deploy/vps-install.sh` (safe to re-run): `scp -P 2127 E:\GTA6\deploy-logs\drainguard.env E:\GTA6\drainguard-platform\deploy\vps-install.sh root@175.145.235.188:/root/` then `ssh -t -p 2127 root@175.145.235.188 "tr -d '\r' < /root/vps-install.sh > /root/dg-install.sh && bash /root/dg-install.sh"` (asks MySQL admin login unless MYSQL_ADMIN/MYSQL_ROOT_PW lines are temporarily in drainguard.env; the script deletes them after use).
- Bridge to production: `python bridge.py --port COM13 --server https://175.145.235.188 --key <DEVICE_KEY from drainguard-platform/.env> --device DG-01`.
- Push to GitHub: `powershell -ExecutionPolicy Bypass -File drainguard-platform\deploy\publish.ps1 -Message "..."` (commits, strips any Claude co-author lines, force-pushes).

## Change log
- 2026-12-05: Diagram redrawn from user photos 1-3 (LCD j47-j62, sensor e5-e8, LEDs). Added full wiring list.
- 2026-12-05: Pot moved out from under the LCD to f27/j28/f29; V0 jumper f28 -> f60.
- 2026-12-05: User built everything and sent 10 verification photos; looks consistent, individual holes not verifiable.
- 2026-12-05: Added CLAUDE.md and `code/drainguard_selftest`.
- 2026-12-05: Built DrainGuard platform (backend, frontend, bridge, firmware, Docker deploy). Fixed during testing: UTC/local time bug in readings endpoint, spike-filter lock-up after genuine step changes, forecast now capped at channel height and levels off on recession, primary device chosen deterministically.
- 2026-12-05: Switched to real device data (simulator data deleted). Added smoothing (median + easing), below-bottom fault flag, signal explanations, calibrate button, history recompute on sensor-height change, .env loader (accepts SMTP_PASS/MAIL_FROM). Email test OK; Telegram waiting on chat id; sensor currently reads ~222 cm (not yet mounted over the real tray).
- 2026-12-05: Added protection against objects in front of the sensor (not water): (1) plausibility gate - a reading that moves faster than `max_rise_cm_min` (default 12 cm/min, editable in Tools) from the last trusted reading is flagged `obstruction` and ignored; the allowance grows with time so a real change is accepted later; (2) alerts need the level to stay high for 20 s (PERSIST_S) and forecast alerts need a sustained rise; (3) dashboard says "Possible object in front of the sensor" and raises an info-level device alert (no message sent). Tests: `python -m pytest backend/tests` (14 pass; uses a throwaway DB and never sends real notifications). Hardware advice given: shield/tube so the sensor only sees the water; second sensor or float switch for real deployments.
- 2026-12-06: Object protection is now an ON/OFF setting in Tools (`object_guard`, default OFF) because the demo pitch is only 3 min and the user must pour water fast. Off = no speed-limit gate and alerts react within ~6 s; On = gate (`max_rise_cm_min`) + 20 s persistence. Demo container: 29 x 23 cm, 21 cm deep, sensor above it; suggested watch/warning/danger water depths 7/10/13 cm (about 0.67 L per cm), calibrate with the container empty first.
- 2026-12-06: Real container set up: sensor 21 cm above empty bottom (mount_height 21), channel width 23, thresholds 7/10/13 cm, object_guard off. Sensor was reading a steady ~15.8 cm to the water (~5 cm of water). Firmware changed: LEDs/buzzer now follow the dashboard state sent by the bridge (`S,0..3`, ingest response includes `state`), local fallback bands 14/11/8 cm distance, buzzer only chirps (150 ms per cycle) in danger, `M,1` mutes. User must re-upload `code/drainguard_firmware` (bridge must be stopped first to free COM13), then restart the bridge.
- 2026-12-06: Faster updates. Firmware samples every 250 ms (4/s, was ~2 s), LCD rewritten without clear() (no flicker), buzzer chirp ~every 1.5 s in danger; bridge drops serial backlog; dashboard polls overview 1 s, readings 1.5 s (10 s for 6h/24h), forecast 2.5 s; gauge animation 0.6 s. Backend overview now uses 20-min window + SQL aggregates for 24 h stats (stays fast at high sample rates). Needs firmware re-upload; bridge must be stopped during upload.
- 2026-12-06: Buzzer changed to a STEADY tone while state is danger (user did not want short chirps); still silent in other states. Needs firmware re-upload.
- 2026-12-06: Pushed to GitHub (https://github.com/DevByError/drainguard, branch main, repo is PUBLIC). Root .gitignore excludes .env, node_modules, .next, *.db, deploy-logs/. User rule: NO Claude co-author/attribution lines in commits (history cleaned with deploy/publish.ps1).
- 2026-12-06: Visual restyle of the dashboard only (no data/logic changes): bento 12-column grid, white 16px-radius cards with soft shadow and hover lift, Inter font, palette A, white tooltips, dot legends, no axis lines, rounded amber rain bars, sparkline on the Water level KPI, ▲/▼ delta chip on Rate of change, mini bars for device signal quality, pill-shaped range tabs, floating Tools drawer. State colours have AA-safe text tones (--ok/--watch/--warn/--danger) and fill tones (--*-fill). Files: app/globals.css, app/layout.tsx, app/page.tsx, components/Gauge.tsx, LevelChart.tsx, Panels.tsx, new lib/theme.tsx. Not committed to git yet. Needs `npm run build` and restart of `npm run start`.
- 2026-12-06: Deployed to the VPS without Docker (pm2 + host MySQL + Caddy IP certificate), see 'VPS deployment'. docker-compose.yml now has `name: drainguard`, caddy behind the `https` profile and the dashboard on 127.0.0.1:${WEB_PORT} (for hosts with Docker). Added deploy/publish.ps1, vps-survey*.sh, vps-install.sh.
- 2026-12-06: Renamed the system to DRAINIQ (dashboard brand/title, API title, alert prefix `[DRAINIQ]`, README, bridge docstring, firmware and self-test LCD text). Folder, repo, pm2, database and file names stay `drainguard*` so the deployment keeps working. Firmware LCD shows DRAINIQ only after a re-upload.
- 2026-12-06: Dashboard languages: English, Bahasa Melayu, 中文, தமிழ், العربية (Arabic is right-to-left). New frontend/lib/i18n.tsx (dictionaries + LanguageProvider/useI18n, missing keys fall back to English, choice saved in localStorage `drainiq-lang`) and components/LangMenu.tsx (globe dropdown next to Tools, keyboard + click-outside). Switching fades the page for 160 ms. Charts and gauge always stay left-to-right; backend alert texts are translated in the browser (Panels.tsx `localAlert`). Fonts: Noto Sans Arabic/Tamil added in layout.tsx. Chart right margin now grows to fit long threshold labels.
- 2026-12-06: Malaysia view + drain-to-flood panel. Header tabs "Drain site" / "Malaysia" (URL #malaysia). New backend/app/regions.py and GET /api/regions: one row per state (16 states/FTs); a site counts for the state named in its `region` text (KL/Putrajaya/Labuan checked before Selangor); states without a site are all zeros and has_data=false (no invented data). Per state: level, state, risk, flow, drain used %, alerts 24h, water passed 24h (hourly flow x time), hourly series (cached 30 s). Overview `live.drain` adds bankfull_cm (= mount height - 4), capacity_pct, flow_full_lps, flow_capacity_pct, freeboard_cm; /api/readings points now include `flow` (Manning estimate). Frontend: components/MalaysiaView.tsx (map, state detail, 24 h chart, risk/flow bars by state, table), components/DrainLink.tsx (rain -> drain level -> flow -> room left -> flood risk chain + flow chart vs full-drain flow), lib/malaysiaMap.ts (Natural Earth outlines, public domain, generated by code/tools/mkmap.py; Borneo shifted 5.9 deg west). All texts in the 5 languages. Flow is an estimate, not a flow meter. Tests: tests/test_regions.py (18 pass). Not pushed or deployed yet (waiting for user OK).
- 2026-12-06: Simulated nationwide network (backend/app/simnet.py). Only while the simulator runs, /api/regions adds 66 simulated drain sensors in real towns across all 16 states (2-5 per state). Levels follow the chosen scenario (calm/storm/flash), each state hit at its own time and strength (east coast strongest); mock 24 h history (afternoon storms). Computed in memory, never written to the database, gone when the simulator stops. Each sensor is marked simulated; the dashboard shows a "Simulation running" banner, small dots for simulated sensors, a dark-ringed dot and a "Real" tag for real sensors, and a sensor list per state. Large numbers use thousands separators. Restart the backend after updating. Not pushed or deployed yet (waiting for user OK).
- 2026-12-06: "Run demo" button in the top bar (components/DemoMenu.tsx) so mentors can find it: dropdown with Steady storm / Flash flood / Dry weather and Stop; while running it turns green and shows "Demo: <scenario>" with a timer. Same simulator as Tools -> Simulator (replaces the old small "Simulator:" tag). Frontend only. Not pushed or deployed yet.
