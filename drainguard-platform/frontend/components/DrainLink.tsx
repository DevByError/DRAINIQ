"use client";
/* "From drain to flood": the chain that links what the drain sensor measures to the flood risk,
   plus the estimated flow over time against the flow of a full drain. */
import { Area, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Live, Rain, ReadingPoint, Site } from "@/lib/api";
import { fmtTime } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { FadeGradient, TipBox, TipRow, activeDot, axisProps, gridProps, ink, lineCursor, palette } from "@/lib/theme";

const ICONS = {
  rain: <><path d="M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15H7z" /><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2" /></>,
  level: <><path d="M3 10c2 0 2-1.5 4.5-1.5S10 10 12 10s2.5-1.5 4.5-1.5S19 10 21 10" /><path d="M3 15c2 0 2-1.5 4.5-1.5S10 15 12 15s2.5-1.5 4.5-1.5S19 15 21 15" /></>,
  flow: <><path d="M3 8h12M3 12h16M3 16h10" /><path d="M17 5l4 3-4 3" /></>,
  room: <><path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" /></>,
  risk: <><path d="M12 3l9.5 17h-19L12 3z" /><path d="M12 10v4M12 17.5v.5" /></>,
};

type Tone = "ok" | "watch" | "warn" | "danger" | "idle";
const toneOf = (pct: number): Tone => (pct >= 85 ? "danger" : pct >= 65 ? "warn" : pct >= 40 ? "watch" : "ok");

function Step({ icon, label, value, unit, sub, pct, tone }: { icon: keyof typeof ICONS; label: string; value: string; unit?: string; sub: string; pct: number; tone: Tone }) {
  return (
    <div className={`chain-step ${tone}`}>
      <div className="chain-top"><span className="chain-ico" aria-hidden><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[icon]}</svg></span><span className="chain-lbl">{label}</span></div>
      <div className="chain-val num" dir="ltr">{value}{unit && <small>{unit}</small>}</div>
      <div className="chain-bar"><i style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} /></div>
      <div className="chain-sub">{sub}</div>
    </div>
  );
}

const Arrow = () => (
  <div className="chain-arrow" aria-hidden>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  </div>
);

function FlowTip({ active, payload, label }: { active?: boolean; payload?: { value: number | null }[]; label?: number }) {
  const { t } = useI18n();
  if (!active || !payload?.length || label === undefined || payload[0].value == null) return null;
  return <TipBox title={fmtTime(label)}><TipRow color={palette.peri}>{t("dl.tip")} <b>{(payload[0].value as number).toFixed(1)} L/s</b></TipRow></TipBox>;
}

export default function DrainLink({ live, rain, site, points }: { live: Live | null; rain?: Rain; site: Site; points: ReadingPoint[] }) {
  const { t } = useI18n();
  const d = live?.drain;
  const rainMm = rain?.available ? rain.next3h_mm : 0;
  const rainPct = rain?.available ? Math.max(Math.min(rainMm / 10, 1) * 100, rain.next3h_max_prob) : 0;
  const cap = d?.capacity_pct ?? 0;
  const fcap = d?.flow_capacity_pct ?? 0;
  const room = d ? Math.max(d.freeboard_cm, 0) : null;
  const risk = live?.risk ?? 0;
  const eta = live?.eta_danger_min;
  const riskTone: Tone = !live ? "idle" : live.state === "danger" ? "danger" : live.state === "warning" ? "warn" : live.state === "watch" ? "watch" : toneOf(risk);
  const riskSub = !live ? t("kpi.noData") : live.state === "danger" ? t("dl.risk.now") : eta != null ? t("dl.risk.eta", { m: Math.round(eta) }) : t("dl.risk.none");

  // break the line where the sensor sent nothing for a while, instead of drawing a flat bridge
  const rows: { t: number; flow: number | null }[] = [];
  const pts = points.filter((p) => p.flow !== undefined).map((p) => ({ t: new Date(p.t).getTime(), flow: p.flow as number }));
  const step = pts.length > 2 ? Math.max(...pts.slice(1).map((p, i) => Math.min(p.t - pts[i].t, 60000)).sort((a, b) => a - b).slice(0, Math.ceil(pts.length / 2))) : 0;
  pts.forEach((p, i) => { if (i && step && p.t - pts[i - 1].t > step * 6) rows.push({ t: pts[i - 1].t + 1, flow: null }); rows.push(p); });
  const full = d?.flow_full_lps ?? 0;
  const top = Math.max(full * 1.08, ...pts.map((r) => r.flow), 1);

  return (
    <div className="panel">
      <div className="panel-h">
        <h2>{t("dl.title")}</h2>
        <small>{t("dl.sub")}</small>
      </div>
      <div className="panel-b">
        <div className="chain">
          <Step icon="rain" label={t("dl.rain")} value={rain?.available ? rainMm.toFixed(1) : "–"} unit="mm"
            sub={rain?.available ? t("dl.rain.sub", { p: Math.round(rain.next3h_max_prob) }) : t("dl.rain.na")} pct={rainPct} tone={rain?.available ? toneOf(rainPct) : "idle"} />
          <Arrow />
          <Step icon="level" label={t("dl.level")} value={live ? live.level_cm.toFixed(1) : "–"} unit="cm"
            sub={d ? t("dl.level.sub", { p: cap.toFixed(0), d: d.bankfull_cm }) : t("kpi.noData")} pct={cap} tone={live ? toneOf(cap) : "idle"} />
          <Arrow />
          <Step icon="flow" label={t("dl.flow")} value={live ? live.flow_lps.toFixed(1) : "–"} unit="L/s"
            sub={d ? t("dl.flow.sub", { p: fcap.toFixed(0), q: d.flow_full_lps.toFixed(0) }) : t("kpi.noData")} pct={fcap} tone={live ? toneOf(fcap) : "idle"} />
          <Arrow />
          <Step icon="room" label={t("dl.room")} value={room !== null ? room.toFixed(1) : "–"} unit="cm"
            sub={t("dl.room.sub")} pct={100 - cap} tone={live ? toneOf(cap) : "idle"} />
          <Arrow />
          <Step icon="risk" label={t("dl.risk")} value={live ? String(risk) : "–"} unit="/ 100" sub={riskSub} pct={risk} tone={riskTone} />
        </div>

        <div className="flow-head">
          <b>{t("dl.chart")}</b>
          {full > 0 && <span className="legend-inline"><i className="dash-red" />{t("dl.full", { q: full.toFixed(0) })}</span>}
        </div>
        <div className="flow-chart" dir="ltr">
          {pts.length < 2 ? (
            <div className="empty" style={{ padding: 30 }}>{t("kpi.noData")}</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                <defs><FadeGradient id="flowFill" color={palette.peri} from={0.3} /></defs>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(v) => fmtTime(v, false)} {...axisProps} minTickGap={40} />
                <YAxis domain={[0, Math.ceil(top / 10) * 10]} width={40} {...axisProps} />
                <Tooltip content={<FlowTip />} cursor={lineCursor} />
                {full > 0 && <ReferenceLine y={full} stroke="var(--danger-fill)" strokeDasharray="4 4" strokeWidth={1.25} />}
                <Area dataKey="flow" type="monotone" connectNulls={false} stroke={palette.periText} strokeWidth={2} fill="url(#flowFill)" dot={false}
                  activeDot={activeDot(palette.periText)} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
        <p className="note" style={{ color: ink.text2 }}>{t("dl.note", { w: site.channel_width_cm })}</p>
      </div>
    </div>
  );
}
