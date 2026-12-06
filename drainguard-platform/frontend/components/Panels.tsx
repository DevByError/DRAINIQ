"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Alert, DeviceSummary, Forecast, Live, Rain, ReadingPoint, Signal, Site, State, STATE_COLOR, fmtTime, post, useNotify,
} from "@/lib/api";
import { Sparkline, TipBox, TipRow, axisProps, barCursor, gridProps, palette } from "@/lib/theme";
import { agoT, useI18n, type T } from "@/lib/i18n";
import { mutate } from "swr";

/* ------------------------------------------------------------- situation */
export function describe(t: T, live: Live | null, site: Site, signal?: Signal): { head: string; sub: string } {
  const unusable = !live || live.signal_age_s > 20;
  if (unusable && signal && signal.last_flag !== "ok") {
    const raw = signal.last_raw_cm;
    const usable = t("sit.usable", { ok: signal.ok_of_last_30, of: signal.of });
    if (signal.last_flag === "below_bottom")
      return { head: t("sit.below.head"), sub: t("sit.below.sub", { raw: raw ?? "–", h: site.mount_height_cm, usable }) };
    if (signal.last_flag === "obstruction")
      return { head: t("sit.obst.head"), sub: t("sit.obst.sub", { lim: site.max_rise_cm_min, usable }) };
    if (signal.last_flag === "no_echo")
      return { head: t("sit.echo.head"), sub: t("sit.echo.sub", { usable }) };
    if (signal.last_flag === "out_of_range")
      return { head: t("sit.range.head"), sub: t("sit.range.sub", { raw: raw ?? "–", usable }) };
    return { head: t("sit.unstable.head"), sub: t("sit.unstable.sub", { usable }) };
  }
  if (!live) return { head: t("sit.wait.head"), sub: t("sit.wait.sub") };
  const lvl = live.level_cm.toFixed(1);
  if (live.signal_age_s > 20)
    return { head: t("sit.lost.head"), sub: t("sit.lost.sub", { s: Math.round(live.signal_age_s), lvl }) };
  const rate = live.rise_rate_cm_min;
  const rising = rate >= 0.05;
  const min = (m: number | null) => (m === null ? null : Math.max(1, Math.round(m)));
  const eW = min(live.eta_warning_min), eD = min(live.eta_danger_min);
  const r = (rate * 60).toFixed(0);
  if (live.state === "danger") return { head: t("sit.danger.head"), sub: t("sit.danger.sub", { lvl, thr: site.thr_danger_cm }) };
  if (live.state === "warning" && eD !== null && eD <= 60 && rising)
    return { head: t("sit.warnEta.head", { m: eD }), sub: t("sit.warnEta.sub", { lvl, r }) };
  if (live.state === "warning") return { head: t("sit.warning.head"), sub: t("sit.warning.sub", { lvl, thr: site.thr_warning_cm }) };
  if (rising && eW !== null && eW <= 60)
    return { head: t("sit.rising.head", { m: eW }), sub: t("sit.rising.sub", { lvl, r }) + (eD !== null && eD <= 60 ? " " + t("sit.rising.extra", { m: eD }) : "") };
  if (live.state === "watch") return { head: t("sit.watch.head"), sub: t("sit.watch.sub", { lvl }) };
  if (rate <= -0.05) return { head: t("sit.falling.head"), sub: t("sit.falling.sub", { lvl, r: (Math.abs(rate) * 60).toFixed(0) }) };
  return { head: t("sit.steady.head"), sub: t("sit.steady.sub", { lvl, p: live.level_pct_of_danger.toFixed(0) }) };
}

export function StateBadge({ state }: { state: State }) {
  const { t } = useI18n();
  const icon = state === "normal" ? "✓" : state === "watch" ? "◐" : state === "warning" ? "▲" : "■";
  return <span className={`state-badge ${state}`}><span aria-hidden>{icon}</span>{t(`state.${state}`)}</span>;
}

/* ------------------------------------------------------------------ KPIs */
export function Kpis({ live, site, signal, points = [] }: { live: Live | null; site: Site; signal?: Signal; points?: ReadingPoint[] }) {
  const { t } = useI18n();
  const v = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? "–" : n.toFixed(d));
  const rate = live?.rise_rate_cm_min ?? 0;
  const arrow = rate >= 0.05 ? "↑" : rate <= -0.05 ? "↓" : "→";
  const parts = live?.risk_parts;
  const total = parts ? parts.level + parts.rise_rate + parts.eta + parts.rain : 0;
  const segs = parts ? [
    { k: t("risk.level"), v: parts.level, c: palette.slate }, { k: t("risk.rise"), v: parts.rise_rate, c: palette.amber },
    { k: t("risk.eta"), v: parts.eta, c: palette.peri }, { k: t("risk.rain"), v: parts.rain, c: palette.gray },
  ] : [];
  const spark = points.slice(-60).map((p) => p.level);
  const dir = rate >= 0.05 ? "up" : rate <= -0.05 ? "down" : "flat";
  return (
    <div className="kpis">
      <div className="kpi">
        <div className="lbl">{t("kpi.level")}</div>
        <div className="row"><div className="val num" dir="ltr">{v(live?.level_cm)}<small>cm</small></div><Sparkline data={spark} id="sp-level" /></div>
        <div className="sub">{live ? t("kpi.level.sub", { p: live.level_pct_of_danger.toFixed(0), thr: site.thr_danger_cm }) : t("kpi.noData")}</div>
      </div>
      <div className="kpi">
        <div className="lbl">{t("kpi.distance")}</div>
        <div className="row"><div className="val num" dir="ltr">{v(live ? live.distance_cm : signal?.last_raw_cm)}<small>cm</small></div></div>
        <div className="sub">{live ? t("kpi.distance.sub", { a: v(live.peak_distance_cm_24h), b: v(live.min_distance_cm_24h) }) : signal?.last_raw_cm != null ? t("kpi.distance.raw") : "—"}</div>
      </div>
      <div className="kpi">
        <div className="lbl">{t("kpi.flow")}</div>
        <div className="row"><div className="val num" dir="ltr">{v(live?.flow_lps)}<small>L/s</small></div></div>
        <div className="sub">{t("kpi.flow.sub")}</div>
      </div>
      <div className="kpi">
        <div className="lbl">{t("kpi.rate")}</div>
        <div className="row"><div className="val num" dir="ltr" style={{ color: rate >= 0.05 ? "var(--warn)" : undefined }}>{arrow} {Math.abs(rate).toFixed(2)}<small>cm/min</small></div></div>
        <div className="sub">
          {live && <span className={`delta ${dir}`} dir="ltr">{dir === "up" ? "▲" : dir === "down" ? "▼" : "▬"} {rate >= 0 ? "+" : "−"}{Math.abs(rate * 60).toFixed(0)} cm/h</span>}
          {live ? t("kpi.rate.peak", { v: v(live.peak_level_cm_24h) }) : "—"}
        </div>
      </div>
      <div className="kpi">
        <div className="lbl">{t("kpi.risk")}</div>
        <div className="row"><div className="val num" dir="ltr" style={{ color: live ? (live.risk >= 70 ? "var(--danger)" : live.risk >= 45 ? "var(--warn)" : live.risk >= 25 ? "var(--watch)" : "var(--ok)") : undefined }}>
          {live ? live.risk : "–"}<small>/ 100</small>
        </div></div>
        {live && (
          <div className="bar-stack" title={segs.map((s) => `${s.k}: ${s.v}`).join("  ·  ")} role="img" aria-label={segs.map((s) => `${s.k} ${s.v}`).join(", ")}>
            {segs.map((s) => <i key={s.k} style={{ width: `${(s.v / Math.max(total, 1)) * 100}%`, background: s.c }} />)}
          </div>
        )}
        <div className="sub">{live ? t("kpi.risk.sub") : "—"}</div>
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
  const { t } = useI18n();
  const fmtRange = (r: [number | null, number | null] | null) => (r && r[0] !== null && r[1] !== null && Math.round(r[0]) !== Math.round(r[1]) ? t("fc.likely", { a: Math.round(r[0]), b: Math.round(r[1]) }) : "");
  const cls = (v: number): State => (v >= site.thr_danger_cm ? "danger" : v >= site.thr_warning_cm ? "warning" : v >= site.thr_watch_cm ? "watch" : "normal");
  const reached = (m: number | null) => m !== null && m <= 0;
  return (
    <div className="panel">
      <div className="panel-h"><h2>{t("fc.title")}</h2><small>{t("fc.next")}</small></div>
      <div className="panel-b">
        {!live || !forecast?.ready ? (
          <div className="empty"><b>{t("fc.learning")}</b>{t("fc.learning.sub")}</div>
        ) : (
          <>
            <div className="eta-row">
              {([["warning", live.eta_warning_min, live.eta_warning_range, site.thr_warning_cm], ["danger", live.eta_danger_min, live.eta_danger_range, site.thr_danger_cm]] as const).map(([k, m, r, thr]) => (
                <div key={k} className={`eta ${k}`}>
                  <small>{t("fc.mark", { state: t(`state.${k}`), thr })}</small>
                  {reached(m) ? <div className="t num">{t("fc.reached")}</div> : m === null ? <div className="t num" style={{ color: "var(--ink-2)" }}>{t("fc.notExpected")}</div> : <div className="t num">{t("fc.inMin", { m: Math.round(m) })}</div>}
                  <small>{reached(m) ? t("fc.above") : m === null ? t("fc.withinHour") : fmtRange(r as [number | null, number | null])}</small>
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
                    <small>{t("fc.inN", { m })}</small>
                    <b className="num" dir="ltr" style={{ color: STATE_COLOR[st] }}>{p.median.toFixed(1)} <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-2)", letterSpacing: 0 }}>cm</span></b>
                    <small><span dir="ltr">{p.low.toFixed(1)}–{p.high.toFixed(1)}</span> · {t(`state.${st}`)}</small>
                  </div>
                );
              })}
            </div>
            <p className="note">{t("fc.note", { c: live.confidence !== null ? Math.round((live.confidence ?? 0) * 100) : "–" })}</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ rain */
export function RainPanel({ rain }: { rain: Rain | undefined }) {
  const { t } = useI18n();
  const data = (rain?.hours ?? []).slice(0, 12).map((h) => ({ t: new Date(h.time + "+08:00").getTime(), mm: h.mm, prob: h.prob }));
  return (
    <div className="panel">
      <div className="panel-h"><h2>{t("rain.title")}</h2><small>{rain?.available ? t("rain.source", { source: rain.source }) : t("rain.unavailable")}</small></div>
      <div className="panel-b">
        {!rain?.available ? (
          <div className="empty"><b>{t("rain.none")}</b>{t("rain.none.sub")}</div>
        ) : (
          <>
            <div className="big-stats">
              <div><div className="v num" dir="ltr">{rain.next3h_mm.toFixed(1)}<small>mm</small></div><div className="l">{t("rain.3h")}</div></div>
              <div><div className="v num" dir="ltr">{Math.round(rain.next3h_max_prob)}<small>%</small></div><div className="l">{t("rain.prob")}</div></div>
            </div>
            <div style={{ height: 170 }} dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="t" tickFormatter={(v) => fmtTime(v, false)} {...axisProps} interval={1} tickMargin={6} />
                  <YAxis {...axisProps} />
                  <Tooltip cursor={barCursor} isAnimationActive={false}
                    content={({ active, payload }) => active && payload?.length ? (
                      <TipBox title={fmtTime(payload[0].payload.t, false)}>
                        <TipRow color={palette.amber}><b>{payload[0].payload.mm.toFixed(1)} mm</b> · {t("rain.chance", { p: Math.round(payload[0].payload.prob) })}</TipRow>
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
  const { t } = useI18n();
  const online = devices.filter((d) => d.status === "online").length;
  return (
    <div className="panel">
      <div className="panel-h"><h2>{t("dev.title")}</h2><small>{devices.length ? t("dev.online", { a: online, b: devices.length }) : t("dev.none")}</small></div>
      <div className="panel-b" style={{ overflowX: "auto" }}>
        {devices.length === 0 ? (
          <div className="empty"><b>{t("dev.empty")}</b>{t("dev.empty.sub")}</div>
        ) : (
          <table>
            <thead><tr><th>{t("dev.h.device")}</th><th>{t("dev.h.status")}</th><th className="r">{t("dev.h.level")}</th><th>{t("dev.h.state")}</th><th className="r">{t("dev.h.signal")}</th><th>{t("dev.h.last")}</th></tr></thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id} className={`click ${selected === d.id ? "sel" : ""}`} onClick={() => onSelect(d.id)} tabIndex={0}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(d.id)} aria-selected={selected === d.id}>
                  <td><b dir="ltr">{d.id}</b>{d.simulated && <span className="tag">{t("dev.simulated")}</span>}<br /><small style={{ color: "var(--text-2)" }}>{d.kind === "HC-SR04 level sensor" ? t("dev.kind") : d.kind}</small></td>
                  <td><span className={`chip ${d.status}`}><span className={`dot ${d.status === "online" ? "live" : d.status === "stale" ? "stale" : "off"}`} />{t(`dev.st.${d.status}`)}</span></td>
                  <td className="r num" dir="ltr" style={{ fontWeight: 650 }}>{d.level_cm !== null ? `${d.level_cm.toFixed(1)} cm` : "–"}</td>
                  <td><span style={{ color: STATE_COLOR[d.state], fontWeight: 600 }}>{t(`state.${d.state}`)}</span></td>
                  <td className="r"><span className="meter" aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, d.health_pct))}%`, background: d.health_pct >= 80 ? "var(--ok-fill)" : d.health_pct >= 50 ? "var(--watch-fill)" : "var(--danger-fill)" }} /></span><b className="num">{d.health_pct}%</b><br /><small style={{ color: "var(--text-2)" }}>{t("dev.samples", { n: d.samples_last_5min })}</small></td>
                  <td>{agoT(t, d.last_seen)}</td>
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
/** Alert texts come from the server in English; rebuild the known ones in the chosen language. */
function localAlert(a: Alert, t: T): { title: string; message: string } {
  const dev = a.device_id;
  const st = (s: string) => (["normal", "watch", "warning", "danger"].includes(s) ? t(`stl.${s}`) : s);
  if (/possible object in front of the sensor$/.test(a.title)) return { title: t("al.obst.title", { dev }), message: t("al.obst.msg") };
  if (/sensor not reading properly$/.test(a.title)) return { title: t("al.sensor.title", { dev }), message: t("al.sensor.msg") };
  let m = a.title.match(/water level at (\w+) stage$/);
  if (m) {
    const state = st(m[1]);
    const hold = a.message.match(/stayed at ([\d.]+) cm or higher for (\d+) s, above the \w+ mark of ([\d.]+) cm/);
    const now = a.message.match(/Water level is ([\d.]+) cm, above the \w+ mark of ([\d.]+) cm/);
    const message = hold ? t("al.level.msgHold", { lvl: hold[1], s: hold[2], state, thr: hold[3] })
      : now ? t("al.level.msg", { lvl: now[1], state, thr: now[2] }) : a.message;
    return { title: t("al.level.title", { dev, state }), message };
  }
  m = a.title.match(/expected to reach (\w+) level in about (\d+) min$/);
  if (m) {
    const state = st(m[1]);
    const x = a.message.match(/rise of (\d+) cm\/hour.*?~(\d+) min \(likely (\d+)-(\d+) min\)/);
    return {
      title: t("al.fc.title", { dev, state, m: m[2] }),
      message: x ? t("al.fc.msg", { r: x[1], state, m: x[2], a: x[3], b: x[4] }) : a.message,
    };
  }
  return { title: a.title, message: a.message };
}

export function AlertsPanel({ alerts }: { alerts: Alert[] | undefined }) {
  const { t } = useI18n();
  const { data: ch } = useNotify();
  const [msg, setMsg] = useState<string>("");
  const active = (alerts ?? []).filter((a) => a.active);
  const recent = (alerts ?? []).filter((a) => !a.active).slice(0, 5);
  const test = async () => {
    setMsg(t("al.sending"));
    try {
      const r = (await post("/api/notify/test")) as Record<string, string>;
      setMsg(Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(" · "));
    } catch { setMsg(t("al.noServer")); }
  };
  const ack = async (id: number) => { await post(`/api/alerts/${id}/ack`); mutate("/api/alerts?limit=30"); };
  const item = (a: Alert) => {
    const txt = localAlert(a, t);
    return (
      <div className={`alert ${a.active ? "" : "resolved"}`} key={a.id}>
        <span className={`sev-ico ${a.severity}`} aria-hidden>{a.severity === "danger" ? "!" : a.severity === "warning" ? "▲" : a.severity === "watch" ? "◐" : "i"}</span>
        <div>
          <h3>{txt.title}</h3>
          <p>{txt.message}</p>
          <div className="meta">
            {t(`al.kind.${a.kind}`)} · <span dir="ltr">{a.device_id}</span> · {agoT(t, a.created_at)}
            {a.eta_at && a.active && <> · {t("al.expected", { t: fmtTime(a.eta_at, false) })}</>}
            {!a.active && <> · {t("al.resolved", { ago: agoT(t, a.resolved_at) })}</>}
          </div>
        </div>
        {a.active && !a.acknowledged ? <button className="btn small" onClick={() => ack(a.id)}>{t("al.ack")}</button> : a.active ? <small style={{ color: "var(--text-2)" }}>{t("al.acked")}</small> : null}
      </div>
    );
  };
  return (
    <div className="panel">
      <div className="panel-h"><h2>{t("al.title")}</h2><small>{active.length ? t("al.active", { n: active.length }) : t("al.clear")}</small></div>
      <div className="panel-b">
        {active.length === 0 && recent.length === 0 && <div className="empty"><b>{t("al.empty")}</b>{t("al.empty.sub")}</div>}
        {active.map(item)}
        {recent.length > 0 && <><div className="section-label">{t("al.resolvedHead")}</div>{recent.map(item)}</>}
        <div className="channels">
          <span style={{ color: "var(--text-2)", fontSize: 13 }}>{t("al.channels")}</span>
          {["telegram", "email", "whatsapp"].map((c) => (
            <span key={c} className={`chip ${ch?.[c] ? "online" : "stale"}`}>{c === "telegram" ? "Telegram" : c === "email" ? "Email" : "WhatsApp"} {ch?.[c] ? t("al.ready") : t("al.notSet")}</span>
          ))}
          <button className="btn small" onClick={test} disabled={!ch || !Object.values(ch).some(Boolean)}>{t("al.test")}</button>
        </div>
        {msg && <p className="note">{msg}</p>}
      </div>
    </div>
  );
}
