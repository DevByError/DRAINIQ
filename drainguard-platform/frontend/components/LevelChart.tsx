"use client";
import { useMemo, useState } from "react";
import { Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { Forecast, ReadingPoint, Site, fmtTime } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { FadeGradient, TipBox, TipRow, activeDot, axisProps, gridProps, lineCursor, palette } from "@/lib/theme";

const RANGES: { key: string; label: string; min: number }[] = [
  { key: "5m", label: "chart.r5m", min: 5 },
  { key: "30m", label: "chart.r30m", min: 30 },
  { key: "1h", label: "chart.r1h", min: 60 },
  { key: "6h", label: "chart.r6h", min: 360 },
  { key: "24h", label: "chart.r24h", min: 1440 },
];

interface Row { t: number; level?: number; fc?: number; band?: [number, number] }

function Tip({ active, payload, label }: { active?: boolean; payload?: { payload: Row }[]; label?: number }) {
  const { t } = useI18n();
  if (!active || !payload?.length || label === undefined) return null;
  const r = payload[0].payload;
  return (
    <TipBox title={fmtTime(label)}>
      {r.level !== undefined && <TipRow color={palette.slate}>{t("chart.tipLevel")} <b>{r.level.toFixed(1)} cm</b></TipRow>}
      {r.fc !== undefined && (
        <TipRow color={palette.peri} dashed>
          {t("chart.tipFc")} <b>{r.fc.toFixed(1)} cm</b>
          {r.band && <span style={{ color: "var(--text-2)" }}> ({t("chart.tipLikely", { a: r.band[0].toFixed(1), b: r.band[1].toFixed(1) })})</span>}
        </TipRow>
      )}
    </TipBox>
  );
}

export default function LevelChart({
  site, points, forecast, range, onRange, nowMs,
}: {
  site: Site; points: ReadingPoint[]; forecast: Forecast | undefined; range: string; onRange: (r: string) => void; nowMs: number;
}) {
  const { t } = useI18n();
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

  const refLabels = [`${t("state.danger")} ${site.thr_danger_cm}`, `${t("state.warning")} ${site.thr_warning_cm}`, `${t("state.watch")} ${site.thr_watch_cm}`];
  const refRight = Math.max(74, Math.ceil(Math.max(...refLabels.map((l) => l.length)) * 7.2) + 14);
  return (
    <div className="panel" style={{ flex: 1, minWidth: 0 }}>
      <div className="panel-h">
        <h2>{t("chart.title")}</h2>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {horizon > 0 && (
            <label className="check">
              <input type="checkbox" checked={showFc} onChange={(e) => setShowFc(e.target.checked)} /> {t("chart.showFc")}
            </label>
          )}
          <div className="tabs" role="group" aria-label={t("chart.range")}>
            {RANGES.map((r) => (
              <button key={r.key} aria-pressed={range === r.key} onClick={() => onRange(r.key)}>{t(r.label)}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="chart-wrap" dir="ltr">
        {points.length < 2 ? (
          <div className="empty"><b>{t("chart.collecting")}</b>{t("chart.collecting.sub")}</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 14, right: refRight, bottom: 4, left: 4 }}>
              <defs>
                <FadeGradient id="lvl" color={palette.slate} />
              </defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="t" type="number" domain={[x0, x1]} scale="time" tickFormatter={(v) => fmtTime(v, rangeMin <= 30)} {...axisProps} tickCount={7} tickMargin={8} />
              <YAxis domain={[0, yMax]} ticks={Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5)} {...axisProps} width={34} unit="" />
              <Tooltip content={<Tip />} cursor={lineCursor} isAnimationActive={false} />
              <ReferenceLine y={site.thr_danger_cm} stroke="var(--danger-fill)" strokeWidth={1.25} strokeDasharray="4 4" label={{ value: `${t("state.danger")} ${site.thr_danger_cm}`, position: "right", fill: "#C9372C", fontSize: 12, fontWeight: 500 }} />
              <ReferenceLine y={site.thr_warning_cm} stroke="var(--warn-fill)" strokeWidth={1.25} strokeDasharray="4 4" label={{ value: `${t("state.warning")} ${site.thr_warning_cm}`, position: "right", fill: "#B4541A", fontSize: 12, fontWeight: 500 }} />
              <ReferenceLine y={site.thr_watch_cm} stroke="var(--watch-fill)" strokeWidth={1.25} strokeDasharray="4 4" label={{ value: `${t("state.watch")} ${site.thr_watch_cm}`, position: "right", fill: "#9A6200", fontSize: 12, fontWeight: 500 }} />
              {showFc && horizon > 0 && <ReferenceLine x={nowMs} stroke="#9CA3AF" strokeDasharray="2 3" label={{ value: t("chart.now"), position: "insideTopLeft", fill: "#6B7280", fontSize: 12 }} />}
              <Area dataKey="band" stroke="none" fill={palette.peri} fillOpacity={0.22} isAnimationActive={false} connectNulls />
              <Area dataKey="level" type="monotone" stroke={palette.slate} strokeWidth={2} fill="url(#lvl)" dot={false} activeDot={activeDot(palette.slate)} isAnimationActive={false} connectNulls />
              <Line dataKey="fc" type="monotone" stroke={palette.peri} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={activeDot(palette.peri)} isAnimationActive={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="legend">
        <span><i style={{ background: palette.slate }} />{t("chart.legLevel")}</span>
        {showFc && horizon > 0 && <span><i className="dash" />{t("chart.legFc")}</span>}
      </div>
    </div>
  );
}
