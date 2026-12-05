"use client";
import { useMemo, useState } from "react";
import { Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { Forecast, ReadingPoint, Site, fmtTime } from "@/lib/api";

const RANGES: { key: string; label: string; min: number }[] = [
  { key: "5m", label: "5 min", min: 5 },
  { key: "30m", label: "30 min", min: 30 },
  { key: "1h", label: "1 hour", min: 60 },
  { key: "6h", label: "6 hours", min: 360 },
  { key: "24h", label: "24 hours", min: 1440 },
];

interface Row { t: number; level?: number; fc?: number; band?: [number, number] }

function Tip({ active, payload, label }: { active?: boolean; payload?: { payload: Row }[]; label?: number }) {
  if (!active || !payload?.length || label === undefined) return null;
  const r = payload[0].payload;
  return (
    <div style={{ background: "var(--ink)", color: "#fff", padding: "8px 11px", borderRadius: 4, fontSize: 12.5, lineHeight: 1.5 }}>
      <div style={{ opacity: 0.7 }}>{fmtTime(label)}</div>
      {r.level !== undefined && <div>Water level <b>{r.level.toFixed(1)} cm</b></div>}
      {r.fc !== undefined && (
        <div style={{ color: "#c9c1ff" }}>
          Forecast <b>{r.fc.toFixed(1)} cm</b>
          {r.band && <span style={{ opacity: 0.8 }}> (likely {r.band[0].toFixed(1)}–{r.band[1].toFixed(1)})</span>}
        </div>
      )}
    </div>
  );
}

export default function LevelChart({
  site, points, forecast, range, onRange, nowMs,
}: {
  site: Site; points: ReadingPoint[]; forecast: Forecast | undefined; range: string; onRange: (r: string) => void; nowMs: number;
}) {
  const [showFc, setShowFc] = useState(true);
  const rangeMin = RANGES.find((r) => r.key === range)!.min;
  const horizon = rangeMin <= 60 ? Math.min(60, Math.max(rangeMin, 15)) : 0;

  const rows = useMemo(() => {
    const out: Row[] = points.map((p) => ({ t: new Date(p.t).getTime(), level: p.level }));
    if (showFc && horizon && forecast?.ready) {
      const lim = nowMs + horizon * 60000;
      for (const f of forecast.points) {
        const t = new Date(f.t).getTime();
        if (t > nowMs && t <= lim) out.push({ t, fc: f.median, band: [f.low, f.high] });
      }
      // join the forecast to the last observation so the cone starts at the line
      const last = points[points.length - 1];
      if (last) out.push({ t: new Date(last.t).getTime() + 1, fc: last.level, band: [last.level, last.level] });
    }
    return out.sort((a, b) => a.t - b.t);
  }, [points, forecast, showFc, horizon, nowMs]);

  const dataMax = Math.max(0, ...rows.map((r) => Math.max(r.level ?? 0, r.band?.[1] ?? 0)));
  const yMax = Math.ceil(Math.max(site.thr_danger_cm + 4, dataMax + 2) / 5) * 5;
  const x0 = nowMs - rangeMin * 60000;
  const x1 = nowMs + (showFc ? horizon : 0) * 60000;

  return (
    <div className="panel" style={{ flex: 1, minWidth: 0 }}>
      <div className="panel-h">
        <h2>Water level over time</h2>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {horizon > 0 && (
            <label style={{ display: "inline-flex", gap: 6, alignItems: "center", color: "var(--ink-2)", cursor: "pointer" }}>
              <input type="checkbox" checked={showFc} onChange={(e) => setShowFc(e.target.checked)} /> Show forecast
            </label>
          )}
          <div className="tabs" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.key} aria-pressed={range === r.key} onClick={() => onRange(r.key)}>{r.label}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="chart-wrap">
        {points.length < 2 ? (
          <div className="empty"><b>Collecting readings</b>The chart fills in as soon as data arrives.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 14, right: 74, bottom: 4, left: 4 }}>
              <defs>
                <linearGradient id="lvl" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#0e7c9b" stopOpacity={0.32} />
                  <stop offset="1" stopColor="#0e7c9b" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#e4eae9" vertical={false} />
              <XAxis dataKey="t" type="number" domain={[x0, x1]} scale="time" tickFormatter={(v) => fmtTime(v, rangeMin <= 30)} tick={{ fontSize: 12, fill: "#6f858d" }} tickLine={false} axisLine={{ stroke: "#d3dcdb" }} tickCount={7} />
              <YAxis domain={[0, yMax]} ticks={Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5)} tick={{ fontSize: 12, fill: "#6f858d" }} tickLine={false} axisLine={false} width={34} unit="" />
              <Tooltip content={<Tip />} cursor={{ stroke: "#0c2b33", strokeDasharray: "3 3" }} isAnimationActive={false} />
              <ReferenceLine y={site.thr_danger_cm} stroke="var(--danger)" strokeWidth={1.5} label={{ value: `Danger ${site.thr_danger_cm}`, position: "right", fill: "#c4283b", fontSize: 12 }} />
              <ReferenceLine y={site.thr_warning_cm} stroke="var(--warn)" strokeWidth={1.5} label={{ value: `Warning ${site.thr_warning_cm}`, position: "right", fill: "#d8601a", fontSize: 12 }} />
              <ReferenceLine y={site.thr_watch_cm} stroke="var(--watch)" strokeWidth={1.5} label={{ value: `Watch ${site.thr_watch_cm}`, position: "right", fill: "#b8860b", fontSize: 12 }} />
              {showFc && horizon > 0 && <ReferenceLine x={nowMs} stroke="#0c2b33" strokeDasharray="2 3" label={{ value: "Now", position: "insideTopLeft", fill: "#44606a", fontSize: 11 }} />}
              <Area dataKey="band" stroke="none" fill="#6a5acd" fillOpacity={0.16} isAnimationActive={false} connectNulls />
              <Area dataKey="level" type="monotone" stroke="#0e7c9b" strokeWidth={2} fill="url(#lvl)" dot={false} activeDot={{ r: 4, stroke: "#fbfcfc", strokeWidth: 2 }} isAnimationActive={false} connectNulls />
              <Line dataKey="fc" type="monotone" stroke="#6a5acd" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={{ r: 4, stroke: "#fbfcfc", strokeWidth: 2 }} isAnimationActive={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <div style={{ display: "flex", gap: 18, padding: "0 18px 14px", color: "var(--ink-2)", fontSize: 12.5, flexWrap: "wrap" }}>
        <span><i style={{ display: "inline-block", width: 18, height: 3, background: "var(--water)", verticalAlign: "middle", marginRight: 6 }} />Measured level (cm)</span>
        {showFc && horizon > 0 && <span><i style={{ display: "inline-block", width: 18, height: 0, borderTop: "3px dashed var(--forecast)", verticalAlign: "middle", marginRight: 6 }} />Forecast, with likely range</span>}
      </div>
    </div>
  );
}
