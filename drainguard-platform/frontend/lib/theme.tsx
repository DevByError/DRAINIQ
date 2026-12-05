"use client";
/* Chart theme: one place for every Recharts default, so all charts share the
   same palette, axes, gridlines and tooltips. Values mirror app/globals.css. */
import type { ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";

export const palette = {
  slate: "#3E4A5B",
  amber: "#E0A458",
  peri: "#8E9CC9",
  periText: "#5B6B9E",
  gray: "#C9CED6",
  coral: "#E07A7A",
} as const;

export const ink = { text: "#1F2937", text2: "#6B7280", text3: "#9CA3AF", grid: "#EEF0F3", card: "#FFFFFF" } as const;

/** Spread onto <CartesianGrid>: light horizontal lines only. */
export const gridProps = { stroke: ink.grid, vertical: false } as const;

/** Spread onto <XAxis>/<YAxis>: no axis line, no ticks, 12px grey labels. */
export const axisProps = {
  tick: { fontSize: 12, fill: ink.text2 },
  tickLine: false,
  axisLine: false,
} as const;

/** Hover cursor for line/area charts and for bar charts. */
export const lineCursor = { stroke: ink.text3, strokeDasharray: "3 3", strokeWidth: 1 };
export const barCursor = { fill: "#F3F4F6", radius: 6 } as const;

/** Active dot shared by all series. */
export const activeDot = (color: string) => ({ r: 4.5, fill: color, stroke: ink.card, strokeWidth: 2 });

/** Vertical gradient for area fills: ~20% opacity fading to 0. */
export function FadeGradient({ id, color, from = 0.2 }: { id: string; color: string; from?: number }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={color} stopOpacity={from} />
      <stop offset="1" stopColor={color} stopOpacity={0} />
    </linearGradient>
  );
}

/** White rounded tooltip with a soft shadow. */
export function TipBox({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="chart-tip">
      {title !== undefined && <div className="t">{title}</div>}
      {children}
    </div>
  );
}
export function TipRow({ color, children, dashed }: { color: string; children: ReactNode; dashed?: boolean }) {
  return (
    <div className="r">
      <i style={dashed ? { width: 10, height: 0, borderRadius: 0, borderTop: `2px dashed ${color}` } : { background: color }} />
      <span>{children}</span>
    </div>
  );
}

/** Tiny axis-free sparkline for KPI cards. */
export function Sparkline({ data, color = palette.slate, id }: { data: number[]; color?: string; id: string }) {
  if (data.length < 2) return <div className="spark" aria-hidden />;
  const rows = data.map((v, i) => ({ i, v }));
  const lo = Math.min(...data), hi = Math.max(...data);
  const pad = Math.max((hi - lo) * 0.15, 0.2);
  return (
    <div className="spark" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs><FadeGradient id={id} color={color} from={0.22} /></defs>
          <YAxis hide domain={[lo - pad, hi + pad]} />
          <Area dataKey="v" type="monotone" stroke={color} strokeWidth={1.75} fill={`url(#${id})`} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
