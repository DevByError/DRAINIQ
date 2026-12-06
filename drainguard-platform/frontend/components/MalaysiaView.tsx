"use client";
/* Malaysia view: state map, national totals, charts per state and a table.
   Numbers come from /api/regions. States without a DRAINIQ sensor are shown as "No sensor" with zeros. */
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { RegionState, Regions, State } from "@/lib/api";
import { fmtTime } from "@/lib/api";
import { useI18n, type T } from "@/lib/i18n";
import { MAP_H, MAP_W, STATES, project } from "@/lib/malaysiaMap";
import { TipBox, TipRow, activeDot, axisProps, barCursor, gridProps, ink, palette } from "@/lib/theme";
import { StateBadge } from "./Panels";

const FILL: Record<State, string> = { normal: "#BFE3D0", watch: "#F3D3A3", warning: "#F2B48C", danger: "#EE8A8D" };
const DOT: Record<State, string> = { normal: "var(--ok-fill)", watch: "var(--watch-fill)", warning: "var(--warn-fill)", danger: "var(--danger-fill)" };
const riskColor = (r: number) => (r >= 70 ? "var(--danger-fill)" : r >= 45 ? "var(--warn-fill)" : r >= 25 ? "var(--watch-fill)" : "var(--ok-fill)");
const LABELLED = new Set(["JHR", "KDH", "KTN", "NSN", "PHG", "PRK", "SBH", "SWK", "SGR", "TRG"]);

/** 1 decimal for small numbers, thousands separators and no decimals for large ones. */
const fmt = (v: number, d = 1) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(d));
const niceMax = (v: number) => { const step = v > 100 ? 50 : v > 20 ? 10 : v > 5 ? 2 : 1; return Math.ceil((v * 1.1) / step) * step; };

export const stName = (t: T, code: string, fallback: string) => {
  const v = t(`st.${code}`);
  return v === `st.${code}` ? fallback : v;
};

function MapCard({ data, selected, onSelect }: { data: Regions; selected: string; onSelect: (c: string) => void }) {
  const { t } = useI18n();
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const byCode = useMemo(() => Object.fromEntries(data.states.map((s) => [s.code, s])), [data]);
  const h = hover ? byCode[hover.code] : null;
  return (
    <div className="panel map-panel">
      <div className="panel-h">
        <h2>{t("my.title")}</h2>
        <div className="map-legend">
          <span><i className="hatch" />{t("my.legend.none")}</span>
          {(["normal", "watch", "warning", "danger"] as State[]).map((s) => <span key={s}><i style={{ background: FILL[s] }} />{t(`state.${s}`)}</span>)}
          <span><i className="mk real" />{t("my.mk.real")}</span>
          {data.simulation.running && <span><i className="mk sim" />{t("my.mk.sim")}</span>}
        </div>
      </div>
      <div className="map-wrap" dir="ltr" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label={t("my.title")}>
          <defs>
            <pattern id="nodata" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#EEF0F3" /><line x1="0" y1="0" x2="0" y2="8" stroke="#E0E3E8" strokeWidth="3" />
            </pattern>
          </defs>
          {STATES.map((g) => {
            const s = byCode[g.code];
            const fill = s?.has_data ? FILL[s.state] : s?.sites ? "#E3E6EB" : "url(#nodata)";
            return (
              <path key={g.code} d={g.d} className={`st ${selected === g.code ? "sel" : ""} ${s?.has_data ? "live" : ""}`} fill={fill}
                onClick={() => onSelect(g.code)}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ code: g.code, x: e.clientX - box.left, y: e.clientY - box.top });
                }}>
                <title>{stName(t, g.code, g.name)}</title>
              </path>
            );
          })}
          {STATES.filter((g) => LABELLED.has(g.code)).map((g) => (
            <text key={g.code} x={g.cx} y={byCode[g.code]?.points.length ? g.cy - 34 : g.cy} className={`st-lbl ${byCode[g.code]?.has_data ? "on" : ""}`} textAnchor="middle">{stName(t, g.code, g.name)}</text>
          ))}
          {data.states.flatMap((s) => s.points.map((p, i) => {
            const [x, y] = project(p.lon, p.lat);
            return (
              <g key={`${s.code}-${i}`} className="site-dot" onClick={() => onSelect(s.code)}>
                {(!p.simulated || p.state === "warning" || p.state === "danger") && <circle cx={x} cy={y} r={p.simulated ? 13 : 18} fill={DOT[p.state]} className="ring" />}
                {p.simulated
                  ? <circle cx={x} cy={y} r="5.5" fill={DOT[p.state]} stroke="#fff" strokeWidth="1.8" />
                  : <circle cx={x} cy={y} r="8.5" fill={DOT[p.state]} stroke="var(--c-slate)" strokeWidth="3" />}
                <title>{`${p.name}${p.simulated ? ` (${t("my.sim.tag")})` : ""} · ${p.level_cm ?? "–"} cm`}</title>
              </g>
            );
          }))}
        </svg>
        {hover && h && (
          <div className="map-tip" style={{ left: hover.x, top: hover.y }}>
            <TipBox title={stName(t, h.code, h.name)}>
              {h.has_data ? (
                <>
                  <TipRow color={DOT[h.state]}>{t(`state.${h.state}`)} · {t("my.d.risk")} <b>{h.risk}</b></TipRow>
                  <TipRow color={palette.slate}>{t("my.d.level")} <b>{h.level_cm.toFixed(1)} cm</b></TipRow>
                  <TipRow color={palette.peri}>{t("my.d.flow")} <b>{fmt(h.flow_lps)} L/s</b></TipRow>
                </>
              ) : <span style={{ color: ink.text2 }}>{t("my.nodata")}</span>}
            </TipBox>
          </div>
        )}
      </div>
      <div className="map-foot"><span>{t("my.click")}</span><span>{t("my.src")}</span></div>
    </div>
  );
}

function Detail({ s }: { s: RegionState }) {
  const { t } = useI18n();
  const rows: [string, string][] = [
    [t("my.d.sites"), String(s.sites)],
    [t("my.d.sensors"), `${s.online} / ${s.sensors}`],
    [t("my.d.level"), `${s.level_cm.toFixed(1)} cm`],
    [t("my.d.flow"), `${fmt(s.flow_lps)} L/s`],
    [t("my.d.peak"), `${s.peak_level_24h.toFixed(1)} cm`],
    [t("my.d.volume"), `${fmt(s.volume_24h_m3)} m³`],
    [t("my.d.alerts"), String(s.alerts_24h)],
    [t("my.d.rain"), `${s.rain_next3h_mm.toFixed(1)} mm`],
  ];
  return (
    <div className="panel detail-panel">
      <div className="panel-h">
        <h2 className="detail-name">{stName(t, s.code, s.name)}</h2>
        {s.has_data ? <StateBadge state={s.state} /> : <span className="chip nodata">{t("my.nodata")}</span>}
      </div>
      <div className="panel-b">
        <div className="detail-risk">
          <div>
            <div className="l">{t("my.d.risk")}</div>
            <div className="v num" dir="ltr" style={{ color: s.has_data ? riskColor(s.risk) : ink.text3 }}>{s.risk}<small>/ 100</small></div>
          </div>
          <div style={{ flex: 1 }}>
            <div className="l">{t("my.d.cap")} <b dir="ltr">{s.capacity_pct.toFixed(0)}%</b></div>
            <div className="cap-bar"><i style={{ width: `${Math.min(100, s.capacity_pct)}%`, background: s.has_data ? riskColor(s.capacity_pct) : ink.grid }} /></div>
          </div>
        </div>
        <dl className="kv">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num" dir="ltr">{v}</dd></div>)}
        </dl>
        {!s.has_data && <p className="note">{t("my.detail.none")}</p>}
        {s.points.length > 0 && (
          <div className="sensor-list">
            <div className="sl-h">{t("my.d.list", { n: s.points.length })}</div>
            {[...s.points].sort((a, b) => b.risk - a.risk).map((p, i) => (
              <div className="sl-row" key={`${p.id}-${i}`}>
                <i className="sl-dot" style={{ background: DOT[p.state] }} />
                <span className="sl-name">{p.name}{p.simulated ? <span className="tag">{t("my.sim.tag")}</span> : <span className="tag real">{t("my.real.tag")}</span>}</span>
                <span className="num" dir="ltr">{p.level_cm != null ? `${p.level_cm.toFixed(1)} cm` : "–"}</span>
                <span className="num sl-flow" dir="ltr">{p.flow_lps != null ? `${p.flow_lps.toFixed(0)} L/s` : ""}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StateBars({ data, field, title, unit, color, onSelect, selected }: {
  data: RegionState[]; field: "risk" | "flow_lps"; title: string; unit: string; color: (s: RegionState) => string; onSelect: (c: string) => void; selected: string;
}) {
  const { t } = useI18n();
  const rows = data.map((s) => ({ code: s.code, name: stName(t, s.code, s.name), v: s[field], s }));
  const max = Math.max(...rows.map((r) => r.v), field === "risk" ? 100 : 1);
  return (
    <div className="panel">
      <div className="panel-h"><h2>{title}</h2><small dir="ltr">{unit}</small></div>
      <div className="bars-wrap" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 6, right: 44, bottom: 0, left: 4 }} barCategoryGap={5}>
            <CartesianGrid {...gridProps} horizontal={false} vertical />
            <XAxis type="number" domain={[0, field === "risk" ? 100 : niceMax(max)]} {...axisProps} />
            <YAxis type="category" dataKey="name" width={118} {...axisProps} tick={{ fontSize: 12, fill: ink.text }} interval={0} />
            <Tooltip cursor={barCursor} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const r = payload[0].payload as (typeof rows)[number];
              return <TipBox title={r.name}>{r.s.has_data ? <TipRow color={color(r.s)}><b>{field === "risk" ? r.v : r.v.toFixed(1)}</b> {unit}</TipRow> : <span>{t("my.nodata")}</span>}</TipBox>;
            }} />
            <Bar dataKey="v" radius={[0, 6, 6, 0]} minPointSize={2} isAnimationActive={false} onClick={(d) => onSelect((d as unknown as { code: string }).code)}
              label={{ position: "right", fontSize: 11.5, fill: ink.text2, formatter: (v: number) => (field === "risk" ? v : v.toFixed(1)) }}>
              {rows.map((r) => <Cell key={r.code} cursor="pointer" fill={r.s.has_data ? color(r.s) : "#E3E6EB"} opacity={selected === r.code || !r.s.has_data ? 1 : 0.85} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Day({ s, rows }: { s: RegionState; rows: { t: string; level_max: number; volume_m3: number; alerts: number; samples: number }[] }) {
  const { t } = useI18n();
  // hours without readings draw no line instead of dropping to 0
  const data = rows.map((r) => ({ ...r, ts: new Date(r.t).getTime(), peak: r.samples ? r.level_max : null }));
  const any = rows.some((r) => r.samples > 0);
  return (
    <div className="panel">
      <div className="panel-h">
        <h2>{t("my.c.24h", { name: stName(t, s.code, s.name) })}</h2>
        <div className="map-legend">
          <span><i style={{ background: palette.amber }} />{t("my.c.volume")}</span>
          <span><i style={{ background: palette.slate }} />{t("my.c.peak")}</span>
        </div>
      </div>
      <div className="day-wrap" dir="ltr">
        {!any ? <div className="empty">{s.has_data || s.sites ? t("my.none24") : t("my.detail.none")}</div> : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="ts" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(v) => fmtTime(v, false)} {...axisProps} minTickGap={36} />
              <YAxis yAxisId="v" width={44} {...axisProps} />
              <YAxis yAxisId="l" orientation="right" width={40} {...axisProps} />
              <Tooltip cursor={barCursor} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof data)[number];
                return (
                  <TipBox title={`${fmtTime(r.ts, false)}–${fmtTime(r.ts + 3600000, false)}`}>
                    <TipRow color={palette.amber}>{t("my.c.volume")} <b>{r.volume_m3.toFixed(1)}</b></TipRow>
                    <TipRow color={palette.slate}>{t("my.c.peak")} <b>{r.level_max.toFixed(1)}</b></TipRow>
                    <TipRow color={palette.coral}>{t("my.c.alerts")} <b>{r.alerts}</b></TipRow>
                  </TipBox>
                );
              }} />
              <Bar yAxisId="v" dataKey="volume_m3" fill={palette.amber} radius={[6, 6, 0, 0]} maxBarSize={26} isAnimationActive={false} />
              <Line yAxisId="l" dataKey="peak" connectNulls={false} type="monotone" stroke={palette.slate} strokeWidth={2} dot={false} activeDot={activeDot(palette.slate)} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export default function MalaysiaView({ data, error }: { data?: Regions; error?: unknown }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return <div className="panel empty" style={{ marginTop: 8 }}><b>{error ? t("conn.off") : t("loading")}</b></div>;
  const tot = data.totals;
  const sel = picked ?? tot.worst_state ?? data.states.find((s) => s.sites)?.code ?? "SGR";
  const s = data.states.find((x) => x.code === sel) ?? data.states[0];
  const hourly = data.hourly[s.code] ?? [];
  const kpis: { l: string; v: string; u?: string; sub: string }[] = [
    { l: t("my.k.states"), v: `${tot.states_monitored}`, u: `/ ${tot.states_total}`, sub: t("my.k.states.sub", { n: tot.states_monitored, t: tot.states_total }) },
    { l: t("my.k.sensors"), v: `${tot.online}`, u: `/ ${tot.sensors}`, sub: t("my.k.sensors.sub", { n: tot.sites }) },
    { l: t("my.k.flow"), v: fmt(tot.flow_lps), u: "L/s", sub: t("my.k.flow.sub") },
    { l: t("my.k.volume"), v: fmt(tot.volume_24h_m3, 0), u: "m³", sub: t("my.k.volume.sub") },
    { l: t("my.k.alerts"), v: `${tot.alerts_24h}`, sub: t("my.k.alerts.sub", { n: tot.active_alerts }) },
  ];
  return (
    <>
      {data.simulation.running && (
        <div className="sim-banner">
          <span className="dot live" />
          <span>{t("my.sim.banner", { name: t(`t.sim.${data.simulation.scenario}`), n: tot.simulated_sensors, s: tot.states_total })}</span>
        </div>
      )}
      <div className="kpis">
        {kpis.map((k) => (
          <div className="kpi" key={k.l}>
            <div className="lbl">{k.l}</div>
            <div className="row"><div className="val num" dir="ltr">{k.v}{k.u && <small>{k.u}</small>}</div></div>
            <div className="sub">{k.sub}</div>
          </div>
        ))}
      </div>
      <section className="bento">
        <div className="span-8 stack"><MapCard data={data} selected={s.code} onSelect={setPicked} /></div>
        <div className="span-4 stack"><Detail s={s} /></div>
        <div className="span-12 stack"><Day s={s} rows={hourly} /></div>
        <div className="span-6 stack">
          <StateBars data={data.states} field="risk" title={t("my.c.risk")} unit="/ 100" color={(x) => riskColor(x.risk)} onSelect={setPicked} selected={s.code} />
        </div>
        <div className="span-6 stack">
          <StateBars data={data.states} field="flow_lps" title={t("my.c.flow")} unit="L/s" color={() => palette.peri} onSelect={setPicked} selected={s.code} />
        </div>
        <div className="span-12 stack">
          <div className="panel">
            <div className="panel-h"><h2>{t("my.t.title")}</h2><small>{t("my.click")}</small></div>
            <div className="panel-b" style={{ overflowX: "auto" }}>
              <table className="states-table">
                <thead><tr>
                  <th>{t("my.t.state")}</th><th>{t("my.t.status")}</th><th className="r">{t("my.t.sensors")}</th><th className="r">{t("my.t.level")}</th>
                  <th className="r">{t("my.t.flow")}</th><th>{t("my.t.cap")}</th><th className="r">{t("my.t.risk")}</th><th className="r">{t("my.t.alerts")}</th><th className="r">{t("my.t.volume")}</th>
                </tr></thead>
                <tbody>
                  {data.states.map((r) => (
                    <tr key={r.code} className={`click ${r.code === s.code ? "sel" : ""} ${r.has_data ? "" : "muted"}`} onClick={() => setPicked(r.code)}>
                      <td><b>{stName(t, r.code, r.name)}</b></td>
                      <td>{r.has_data ? <StateBadge state={r.state} /> : <span className="chip nodata">{t("my.nodata")}</span>}</td>
                      <td className="r num" dir="ltr">{r.online} / {r.sensors}</td>
                      <td className="r num" dir="ltr">{r.level_cm.toFixed(1)} cm</td>
                      <td className="r num" dir="ltr">{fmt(r.flow_lps)} L/s</td>
                      <td><span className="meter"><i style={{ width: `${Math.min(100, r.capacity_pct)}%`, background: riskColor(r.capacity_pct) }} /></span><span className="num" dir="ltr">{r.capacity_pct.toFixed(0)}%</span></td>
                      <td className="r num" dir="ltr" style={{ color: r.has_data ? riskColor(r.risk) : undefined, fontWeight: 600 }}>{r.risk}</td>
                      <td className="r num" dir="ltr">{r.alerts_24h}</td>
                      <td className="r num" dir="ltr">{fmt(r.volume_24h_m3)} m³</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
