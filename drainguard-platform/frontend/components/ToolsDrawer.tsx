"use client";
import { useEffect, useState } from "react";
import { mutate } from "swr";
import { Site, SimStatus, post, put } from "@/lib/api";

export default function ToolsDrawer({ site, sim, device, onClose }: { site: Site; sim: SimStatus | undefined; device: string | null; onClose: () => void }) {
  const [form, setForm] = useState<Site>(site);
  const [scenario, setScenario] = useState("storm");
  const [extra, setExtra] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (k: keyof Site, v: string) => setForm({ ...form, [k]: k === "name" || k === "region" ? v : Number(v) });
  const num = (k: keyof Site, label: string, hint?: string, step = "any") => (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} type="number" step={step} value={form[k] as number} onChange={(e) => set(k, e.target.value)} />
      {hint && <small>{hint}</small>}
    </div>
  );

  const save = async () => {
    try {
      await put("/api/site", { ...form, id: undefined });
      mutate((k: unknown) => typeof k === "string" && k.startsWith("/api/"));
      setMsg({ ok: true, text: "Saved. All charts and alerts now use these values." });
    } catch (e) {
      setMsg({ ok: false, text: "Not saved. Thresholds must rise: watch < warning < danger, and all sizes must be above zero." });
    }
  };
  const calibrate = async () => {
    if (!device) return;
    try {
      const s = (await post(`/api/site/calibrate?device=${device}`)) as Site;
      setForm(s);
      mutate((k: unknown) => typeof k === "string" && k.startsWith("/api/"));
      setMsg({ ok: true, text: `Sensor height set to ${s.mount_height_cm} cm. Recent readings were recalculated.` });
    } catch (e) {
      let text = "Could not calibrate.";
      try { text = JSON.parse((e as Error).message).detail ?? text; } catch { /* keep default */ }
      setMsg({ ok: false, text });
    }
  };
  const simStart = async () => { await post("/api/simulator/start", { scenario, extra_devices: extra }); mutate("/api/simulator"); };
  const simStop = async () => { await post("/api/simulator/stop"); mutate("/api/simulator"); };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Tools">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Tools</h2><button className="btn small" onClick={onClose}>Close</button>
        </div>

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>Calibrate the sensor</h2>
        <p style={{ color: "var(--ink-2)", marginTop: 4 }}>Hold the sensor steady where it will sit, over the empty channel or tray. Press the button and the dashboard takes the distance it reads now as “zero water”.</p>
        <div style={{ marginTop: 12 }}><button className="btn primary" onClick={calibrate} disabled={!device}>Set sensor height from current reading</button></div>
        {msg && <p className={msg.ok ? "ok-msg" : "err"}>{msg.text}</p>}

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>Demo simulator</h2>
        <p style={{ color: "var(--ink-2)", marginTop: 4 }}>Creates realistic readings without hardware. It runs through the same pipeline as the real sensor, so forecasts and alerts behave identically.</p>
        <div className="field">
          <label htmlFor="scn">Scenario</label>
          <select id="scn" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {Object.entries(sim?.scenarios ?? { storm: "Steady storm", flash: "Flash flood", calm: "Dry weather" }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <label style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
          <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} /> Also add two more simulated devices
        </label>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button className="btn primary" onClick={simStart}>{sim?.running ? "Restart" : "Start simulator"}</button>
          {sim?.running && <button className="btn" onClick={simStop}>Stop</button>}
        </div>
        {sim?.running && <p className="ok-msg">Running “{sim.scenario}” for {Math.floor(sim.elapsed_s / 60)} min {sim.elapsed_s % 60} s.</p>}

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>Site and channel</h2>
        <div className="field"><label htmlFor="name">Site name</label><input id="name" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
        <div className="field"><label htmlFor="region">Area</label><input id="region" value={form.region} onChange={(e) => set("region", e.target.value)} /></div>
        <div className="grid2">{num("lat", "Latitude")}{num("lon", "Longitude")}</div>
        {num("mount_height_cm", "Sensor height above channel bottom (cm)", "Water level = this height minus the distance the sensor reads.")}
        <div className="grid2">
          {num("channel_width_cm", "Channel width (cm)")}
          {num("channel_slope", "Channel slope", "e.g. 0.005 = 0.5%", "0.0005")}
        </div>
        {num("manning_n", "Roughness (Manning n)", "Concrete drain ≈ 0.013, earth channel ≈ 0.025", "0.001")}
        <div className="grid2">
          {num("thr_watch_cm", "Watch level (cm)")}
          {num("thr_warning_cm", "Warning level (cm)")}
        </div>
        {num("thr_danger_cm", "Danger level (cm)")}
        <label style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "flex-start", cursor: "pointer" }}>
          <input type="checkbox" checked={form.object_guard} onChange={(e) => setForm({ ...form, object_guard: e.target.checked })} style={{ marginTop: 4 }} />
          <span>
            <b>Object protection</b> {form.object_guard ? "(on)" : "(off)"}
            <small style={{ display: "block", color: "var(--ink-2)" }}>
              On: a reading that changes faster than the limit below is treated as an object in front of the sensor, and alerts wait 20 seconds. Use it for a real drain.
              Off: any speed counts as water and alerts react at once. Use it for a fast demo.
            </small>
          </span>
        </label>
        {form.object_guard && num("max_rise_cm_min", "Fastest believable level change (cm per minute)", "Real drains: about 5. Small demo container: about 25.")}
        <div style={{ marginTop: 16 }}><button className="btn primary" onClick={save}>Save settings</button></div>
        {msg && <p className={msg.ok ? "ok-msg" : "err"}>{msg.text}</p>}
      </aside>
    </>
  );
}
