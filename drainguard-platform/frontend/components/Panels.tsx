"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Alert, DeviceSummary, Forecast, Live, Rain, ReadingPoint, Signal, Site, State, STATE_COLOR, STATE_LABEL, ago, fmtTime, post, useNotify,
} from "@/lib/api";
import { Sparkline, TipBox, TipRow, axisProps, barCursor, gridProps, palette } from "@/lib/theme";
import { mutate } from "swr";

/* ------------------------------------------------------------- situation */
export function describe(live: Live | null, site: Site, signal?: Signal): { head: string; sub: string } {
  const unusable = !live || live.signal_age_s > 20;
  if (unusable && signal && signal.last_flag !== "ok") {
    const raw = signal.last_raw_cm;
    const usable = `Only ${signal.ok_of_last_30} of the last ${signal.of} readings were usable.`;
    if (signal.last_flag === "below_bottom")
      return { head: "Sensor reads farther than the channel bottom", sub: `The sensor reads ${raw} cm but the sensor height is set to ${site.mount_height_cm} cm. Aim it at the water surface, or open Tools and settings and press “Set sensor height from current reading”. ${usable}` };
    if (signal.last_flag === "obstruction")
      return { head: "Possible object in front of the sensor", sub: `The reading changed faster than water can (limit ${site.max_rise_cm_min} cm per minute), so it is being ignored and no flood alert is raised. Remove anything between the sensor and the water. ${usable}` };
    if (signal.last_flag === "no_echo")
      return { head: "The sensor hears no echo", sub: `Aim it straight down at a flat surface 5–200 cm away and check the TRIG and ECHO wires. ${usable}` };
    if (signal.last_flag === "out_of_range")
      return { head: "Sensor reading is out of range", sub: `It reads ${raw ?? "–"} cm; the sensor only works between 2 and 400 cm. ${usable}` };
    return { head: "Sensor readings are unstable", sub: `The last readings jump around. Hold the sensor steady over a flat surface. ${usable}` };
  }
  if (!live) return { head: "Waiting for the first reading", sub: "Plug in the sensor bridge, or start the simulator from the Tools menu." };
  const lvl = live.level_cm.toFixed(1);
  if (live.signal_age_s > 20)
    return { head: "Sensor signal lost", sub: `No good reading for ${Math.round(live.signal_age_s)} s. Showing the last good level, ${lvl} cm. Check that the sensor faces a flat surface and the wires are firm.` };
  const rate = live.rise_rate_cm_min;
  const rising = rate >= 0.05;
  const min = (m: number | null) => (m === null ? null : Math.max(1, Math.round(m)));
  const eW = min(live.eta_warning_min), eD = min(live.eta_danger_min);
  if (live.state === "danger") return { head: "Danger level reached", sub: `Water is at ${lvl} cm, above the danger mark of ${site.thr_danger_cm} cm.` };
  if (live.state === "warning" && eD !== null && eD <= 60 && rising)
    return { head: `Warning level. Danger mark in about ${eD} min`, sub: `Water is at ${lvl} cm and rising ${(rate * 60).toFixed(0)} cm per hour.` };
  if (live.state === "warning") return { head: "Warning level reached", sub: `Water is at ${lvl} cm, above the warning mark of ${site.thr_warning_cm} cm.` };
  if (rising && eW !== null && eW <= 60)
    return { head: `Rising: warning level in about ${eW} min`, sub: `Water is at ${lvl} cm, rising ${(rate * 60).toFixed(0)} cm per hour.${eD !== null && eD <= 60 ? ` Danger mark expected in about ${eD} min.` : ""}` };
  if (live.state === "watch") return { head: "Water is above the watch mark", sub: `At ${lvl} cm. No further rise is forecast within the hour.` };
  if (rate <= -0.05) return { head: "Water is falling", sub: `At ${lvl} cm and dropping ${(Math.abs(rate) * 60).toFixed(0)} cm per hour.` };
  return { head: "Water level is steady and safe", sub: `At ${lvl} cm, ${live.level_pct_of_danger.toFixed(0)}% of the way to the danger mark.` };
}

export function StateBadge({ state }: { state: State }) {
  const icon = state === "normal" ? "✓" : state === "watch" ? "◐" : state === "warning" ? "▲" : "■";
  return <span className={`state-badge ${state}`}><span aria-hidden>{icon}</span>{STATE_LABEL[state]}</span>;
}

/* ------------------------------------------------------------------ KPIs */
export function Kpis({ live, site, signal, points = [] }: { live: Live | null; site: Site; signal?: Signal; points?: ReadingPoint[] }) {
  const v = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? "–" : n.toFixed(d));
  const rate = live?.rise_rate_cm_min ?? 0;
  const arrow = rate >= 0.05 ? "↑" : rate <= -0.05 ? "↓" : "→";
  const parts = live?.risk_parts;
  const total = parts ? parts.level + parts.rise_rate + parts.eta + parts.rain : 0;
  const segs = parts ? [
    { k: "Level", v: parts.level, c: palette.slate }, { k: "Rise rate", v: parts.rise_rate, c: palette.amber },
    { k: "Time to threshold", v: parts.eta, c: palette.peri }, { k: "Rain outlook", v: parts.rain, c: palette.gray },
  ] : [];
  const spark = points.slice(-60).map((p) => p.level);
  const dir = rate >= 0.05 ? "up" : rate <= -0.05 ? "down" : "flat";
  return (
    <div className="kpis">
      <div className="kpi">
        <div className="lbl">Water level</div>
        <div className="row"><div className="val num">{v(live?.level_cm)}<small>cm</small></div><Sparkline data={spark} id="sp-level" /></div>
        <div className="sub">{live ? `${live.level_pct_of_danger.toFixed(0)}% of danger mark (${site.thr_danger_cm} cm)` : "No data yet"}</div>
      </div>
      <div className="kpi">
        <div className="lbl">Sensor distance</div>
        <div className="row"><div className="val num">{v(live ? live.distance_cm : signal?.last_raw_cm)}<small>cm</small></div></div>
        <div className="sub">{live ? `Highest in 24 h ${v(live.peak_distance_cm_24h)} · lowest ${v(live.min_distance_cm_24h)}` : signal?.last_raw_cm != null ? "Raw reading, not usable at the current sensor height" : "—"}</div>
      </div>
      <div className="kpi">
        <div className="lbl">Estimated flow</div>
        <div className="row"><div className="val num">{v(live?.flow_lps)}<small>L/s</small></div></div>
        <div className="sub">From level and channel shape (Manning)</div>
      </div>
      <div className="kpi">
        <div className="lbl">Rate of change</div>
        <div className="row"><div className="val num" style={{ color: rate >= 0.05 ? "var(--warn)" : undefined }}>{arrow} {Math.abs(rate).toFixed(2)}<small>cm/min</small></div></div>
        <div className="sub">
          {live && <span className={`delta ${dir}`}>{dir === "up" ? "▲" : dir === "down" ? "▼" : "▬"} {rate >= 0 ? "+" : "−"}{Math.abs(rate * 60).toFixed(0)} cm/h</span>}
          {live ? `peak level 24 h ${v(live.peak_level_cm_24h)} cm` : "—"}
        </div>
      </div>
      <div className="kpi">
        <div className="lbl">Flood risk score</div>
        <div className="row"><div className="val num" style={{ color: live ? (live.risk >= 70 ? "var(--danger)" : live.risk >= 45 ? "var(--warn)" : live.risk >= 25 ? "var(--watch)" : "var(--ok)") : undefined }}>
          {live ? live.risk : "–"}<small>/ 100</small>
        </div></div>
        {live && (
          <div className="bar-stack" title={segs.map((s) => `${s.k}: ${s.v}`).join("  ·  ")} role="img" aria-label={segs.map((s) => `${s.k} ${s.v}`).join(", ")}>
            {segs.map((s) => <i key={s.k} style={{ width: `${(s.v / Math.max(total, 1)) * 100}%`, background: s.c }} />)}
          </div>
        )}
        <div className="sub">{live ? "Level, rise rate, time-to-threshold, rain" : "—"}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- forecast */
function at(forecast: Forecast, minutes: number) {
  if (!forecast.ready || !forecast.points.length) return null;
  const t0 = new Date(forecast.points[0].t).getTime();
  let best = forecast.points[0], bd = Infinity;
  for (const p of forecast.points) {
    const d = Math.abs((new Date(p.t).getTime() - t0) / 60000 - minutes);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function ForecastPanel({ live, forecast, site }: { live: Live | null; forecast: Forecast | undefined; site: Site }) {
  const fmtRange = (r: [number | null, number | null] | null) => (r && r[0] !== null && r[1] !== null && Math.round(r[0]) !== Math.round(r[1]) ? `likely ${Math.round(r[0])}–${Math.round(r[1])} min` : "");
  const cls = (v: number): State => (v >= site.thr_danger_cm ? "danger" : v >= site.thr_warning_cm ? "warning" : v >= site.thr_watch_cm ? "watch" : "normal");
  const reached = (m: number | null) => m !== null && m <= 0;
  return (
    <div className="panel">
      <div className="panel-h"><h2>What is coming</h2><small>Next 60 minutes</small></div>
      <div className="panel-b">
        {!live || !forecast?.ready ? (
          <div className="empty"><b>Learning the trend</b>The forecast starts after about 20 seconds of readings.</div>
        ) : (
          <>
            <div className="eta-row">
              {([["warning", live.eta_warning_min, live.eta_warning_range, site.thr_warning_cm], ["danger", live.eta_danger_min, live.eta_danger_range, site.thr_danger_cm]] as const).map(([k, m, r, thr]) => (
                <div key={k} className={`eta ${k}`}>
                  <small>{STATE_LABEL[k]} mark ({thr} cm)</small>
                  {reached(m) ? <div className="t num">Reached</div> : m === null ? <div className="t num" style={{ color: "var(--ink-2)" }}>Not expected</div> : <div className="t num">in ~{Math.round(m)} min</div>}
                  <small>{reached(m) ? "Water is above this mark" : m === null ? "within the next hour" : fmtRange(r as [number | null, number | null])}</small>
                </div>
              ))}
            </div>
            <div className="fc-grid">
              {[15, 30, 60].map((m) => {
                const p = at(forecast, m);
                if (!p) return null;
                const st = cls(p.median);
                return (
                  <div className="fc-cell" key={m}>
                    <small>In {m} min</small>
                    <b className="num" style={{ color: STATE_COLOR[st] }}>{p.median.toFixed(1)} <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-2)", letterSpacing: 0 }}>cm</span></b>
                    <small>{p.low.toFixed(1)}–{p.high.toFixed(1)} · {STATE_LABEL[st]}</small>
                  </div>
                );
              })}
            </div>
            <p className="note">
              Online trend model on the last 10 minutes (robust slope, damped), widened by sensor noise and adjusted for the rain outlook.
              Trend clarity {live.confidence !== null ? Math.round((live.confidence ?? 0) * 100) : "–"}% (how clean the recent rise is). A decision aid, not an official warning.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ rain */
export function RainPanel({ rain }: { rain: Rain | undefined }) {
  const data = (rain?.hours ?? []).slice(0, 12).map((h) => ({ t: new Date(h.time + "+08:00").getTime(), mm: h.mm, prob: h.prob }));
  return (
    <div className="panel">
      <div className="panel-h"><h2>Rain outlook</h2><small>{rain?.available ? `${rain.source} · next 12 h` : "Unavailable"}</small></div>
      <div className="panel-b">
        {!rain?.available ? (
          <div className="empty"><b>No rain forecast</b>The server could not reach the weather service. Level forecasts still work.</div>
        ) : (
          <>
            <div className="big-stats">
              <div><div className="v num">{rain.next3h_mm.toFixed(1)}<small>mm</small></div><div className="l">expected in 3 hours</div></div>
              <div><div className="v num">{Math.round(rain.next3h_max_prob)}<small>%</small></div><div className="l">highest chance of rain</div></div>
            </div>
            <div style={{ height: 170 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="t" tickFormatter={(v) => fmtTime(v, false)} {...axisProps} interval={1} tickMargin={6} />
                  <YAxis {...axisProps} />
                  <Tooltip cursor={barCursor} isAnimationActive={false}
                    content={({ active, payload }) => active && payload?.length ? (
                      <TipBox title={fmtTime(payload[0].payload.t, false)}>
                        <TipRow color={palette.amber}><b>{payload[0].payload.mm.toFixed(1)} mm</b> · {Math.round(payload[0].payload.prob)}% chance</TipRow>
                      </TipBox>) : null} />
                  <Bar dataKey="mm" fill={palette.amber} radius={[5, 5, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- devices */
export function DevicesPanel({ devices, selected, onSelect }: { devices: DeviceSummary[]; selected: string | null; onSelect: (id: string) => void }) {
  const online = devices.filter((d) => d.status === "online").length;
  return (
    <div className="panel">
      <div className="panel-h"><h2>Devices</h2><small>{devices.length ? `${online} of ${devices.length} online` : "None connected"}</small></div>
      <div className="panel-b" style={{ overflowX: "auto" }}>
        {devices.length === 0 ? (
          <div className="empty"><b>No devices yet</b>A device appears here the first time the bridge sends a reading.</div>
        ) : (
          <table>
            <thead><tr><th>Device</th><th>Status</th><th className="r">Level</th><th>State</th><th className="r">Signal quality</th><th>Last reading</th></tr></thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className={`click ${selected === d.id ? "sel" : ""}`} onClick={() => onSelect(d.id)} tabIndex={0}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(d.id)} aria-selected={selected === d.id}>
                  <td><b>{d.id}</b>{d.simulated && <span className="tag">simulated</span>}<br /><small style={{ color: "var(--text-2)" }}>{d.kind}</small></td>
                  <td><span className={`chip ${d.status}`}><span className={`dot ${d.status === "online" ? "live" : d.status === "stale" ? "stale" : "off"}`} />{d.status === "online" ? "Online" : d.status === "stale" ? "Delayed" : "Offline"}</span></td>
                  <td className="r num" style={{ fontWeight: 650 }}>{d.level_cm !== null ? `${d.level_cm.toFixed(1)} cm` : "–"}</td>
                  <td><span style={{ color: STATE_COLOR[d.state], fontWeight: 600 }}>{STATE_LABEL[d.state]}</span></td>
                  <td className="r"><span className="meter" aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, d.health_pct))}%`, background: d.health_pct >= 80 ? "var(--ok-fill)" : d.health_pct >= 50 ? "var(--watch-fill)" : "var(--danger-fill)" }} /></span><b className="num">{d.health_pct}%</b><br /><small style={{ color: "var(--text-2)" }}>{d.samples_last_5min} readings / 5 min</small></td>
                  <td>{ago(d.last_seen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- alerts */
export function AlertsPanel({ alerts }: { alerts: Alert[] | undefined }) {
  const { data: ch } = useNotify();
  const [msg, setMsg] = useState<string>("");
  const active = (alerts ?? []).filter((a) => a.active);
  const recent = (alerts ?? []).filter((a) => !a.active).slice(0, 5);
  const test = async () => {
    setMsg("Sending…");
    try {
      const r = (await post("/api/notify/test")) as Record<string, string>;
      setMsg(Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(" · "));
    } catch { setMsg("Could not reach the server."); }
  };
  const ack = async (id: number) => { await post(`/api/alerts/${id}/ack`); mutate("/api/alerts?limit=30"); };
  const item = (a: Alert) => (
    <div className={`alert ${a.active ? "" : "resolved"}`} key={a.id}>
      <span className={`sev-ico ${a.severity}`} aria-hidden>{a.severity === "danger" ? "!" : a.severity === "warning" ? "▲" : a.severity === "watch" ? "◐" : "i"}</span>
      <div>
        <h3>{a.title}</h3>
        <p>{a.message}</p>
        <div className="meta">
          {a.kind === "forecast" ? "Forecast" : a.kind === "device" ? "Device" : "Level"} · {a.device_id} · {ago(a.created_at)}
          {a.eta_at && a.active && <> · expected around {fmtTime(a.eta_at, false)}</>}
          {!a.active && <> · resolved {ago(a.resolved_at)}</>}
        </div>
      </div>
      {a.active && !a.acknowledged ? <button className="btn small" onClick={() => ack(a.id)}>Acknowledge</button> : a.active ? <small style={{ color: "var(--text-2)" }}>Acknowledged</small> : null}
    </div>
  );
  return (
    <div className="panel">
      <div className="panel-h"><h2>Alerts</h2><small>{active.length ? `${active.length} active` : "All clear"}</small></div>
      <div className="panel-b">
        {active.length === 0 && recent.length === 0 && <div className="empty"><b>No alerts</b>Alerts appear here, and go out by message, when a flood is forecast or a device fails.</div>}
        {active.map(item)}
        {recent.length > 0 && <><div className="section-label">Recently resolved</div>{recent.map(item)}</>}
        <div className="channels">
          <span style={{ color: "var(--text-2)", fontSize: 13 }}>Message channels:</span>
          {["telegram", "email", "whatsapp"].map((c) => (
            <span key={c} className={`chip ${ch?.[c] ? "online" : "stale"}`} style={{ textTransform: "capitalize" }}>{c} {ch?.[c] ? "ready" : "not set up"}</span>
          ))}
          <button className="btn small" onClick={test} disabled={!ch || !Object.values(ch).some(Boolean)}>Send test message</button>
        </div>
        {msg && <p className="note">{msg}</p>}
      </div>
    </div>
  );
}
