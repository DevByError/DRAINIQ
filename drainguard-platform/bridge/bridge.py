"""DrainGuard laptop bridge: Arduino (USB serial) -> DrainGuard server (HTTPS).

The Arduino prints one line per reading, e.g.   D,23.4     (distance in cm)
or    D,ERR     when the sensor got no echo. This script forwards each reading and sends the
dashboard's state back as   S,0..3   (normal, watch, warning, danger) for the LEDs and buzzer.

Usage:
    pip install pyserial requests
    python bridge.py --port COM13 --server https://your-domain --key YOUR_DEVICE_KEY --device DG-01
"""
import argparse
import sys
import time

import requests
import serial


STATES = {"normal": 0, "watch": 1, "warning": 2, "danger": 3}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", required=True, help="Serial port of the Arduino, e.g. COM13 or /dev/ttyUSB0")
    ap.add_argument("--server", default="http://localhost:3000", help="Dashboard URL (the /api path is added)")
    ap.add_argument("--key", default="demo-key", help="Device key configured on the server (DEVICE_KEY)")
    ap.add_argument("--device", default="DG-01", help="Device id shown in the dashboard")
    ap.add_argument("--baud", type=int, default=9600)
    a = ap.parse_args()

    url = a.server.rstrip("/") + "/api/ingest"
    sess = requests.Session()
    sent = failed = 0
    while True:
        try:
            with serial.Serial(a.port, a.baud, timeout=3) as ser:
                print(f"Reading {a.port} -> {url} as {a.device}. Press Ctrl+C to stop.")
                ser.reset_input_buffer()
                while True:
                    if ser.in_waiting > 120:
                        ser.reset_input_buffer()          # fell behind: skip old readings, stay live
                    line = ser.readline().decode("ascii", "ignore").strip()
                    if not line.startswith("D,"):
                        continue                              # ignore boot text / other lines
                    raw = line[2:]
                    dist = None if raw == "ERR" else float(raw)
                    try:
                        r = sess.post(url, json={"device_id": a.device, "distance_cm": dist},
                                      headers={"X-Device-Key": a.key}, timeout=5)
                        r.raise_for_status()
                        sent += 1
                        # Tell the Arduino the dashboard's state so its LEDs/buzzer match the screen.
                        st = STATES.get(r.json().get("state"))
                        if st is not None:
                            ser.write(f"S,{st}\n".encode())
                        print(f"\r{time.strftime('%H:%M:%S')}  distance={raw:>6}  sent={sent} failed={failed}", end="", flush=True)
                    except requests.RequestException as e:
                        failed += 1
                        print(f"\nSend failed ({e.__class__.__name__}); will keep trying. failed={failed}")
        except serial.SerialException as e:
            print(f"\nSerial problem: {e}. Is the Arduino plugged in and the Serial Monitor closed? Retrying in 3 s...")
            time.sleep(3)
        except KeyboardInterrupt:
            print("\nStopped.")
            return 0


if __name__ == "__main__":
    sys.exit(main())
