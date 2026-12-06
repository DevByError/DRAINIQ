"use client";
import { Site, State, STATE_COLOR } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

interface Props {
  site: Site;
  levelCm: number | null;
  distanceCm: number | null;
  state: State;
  forecast30: number | null;
  rising: boolean;
  deviceId: string | null;
}

/** The sensor hangs above the channel and measures the distance down to the water.
 *  Level = mounting height - distance. This gauge draws exactly that, with the three
 *  alert marks, so a viewer can read the physics at a glance. */
export default function Gauge({ site, levelCm, distanceCm, state, forecast30, rising, deviceId }: Props) {
  const { t } = useI18n();
  const W = 330, H = 520;
  const top = 64, bottom = 478;
  const tubeX = 122, tubeW = 58;
  const max = site.mount_height_cm;
  const yOf = (cm: number) => bottom - (Math.min(Math.max(cm, 0), max) / max) * (bottom - top);
  const has = levelCm !== null;
  const ySurface = yOf(levelCm ?? 0);
  const color = STATE_COLOR[state];
  const pillY = Math.max(ySurface, 150);
  const marks: { cm: number; label: string; c: string }[] = [
    { cm: site.thr_danger_cm, label: t("state.danger"), c: "var(--danger)" },
    { cm: site.thr_warning_cm, label: t("state.warning"), c: "var(--warn)" },
    { cm: site.thr_watch_cm, label: t("state.watch"), c: "var(--watch)" },
  ];
  const bands = [
    { from: 0, to: site.thr_watch_cm, c: "var(--ok-bg)" },
    { from: site.thr_watch_cm, to: site.thr_warning_cm, c: "var(--watch-bg)" },
    { from: site.thr_warning_cm, to: site.thr_danger_cm, c: "var(--warn-bg)" },
    { from: site.thr_danger_cm, to: max, c: "var(--danger-bg)" },
  ];
  const wave = (w: number) => {
    let d = `M0 6`;
    for (let x = 0; x <= w + 120; x += 30) d += ` q15 -6 30 0`;
    return d + ` V200 H0 Z`;
  };

  return (
    <div className="panel gauge-panel">
      <div className="panel-h">
        <h2>{t("g.title")}</h2>
        <small dir="ltr">{deviceId ?? t("g.noDevice")}</small>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={has ? t("g.aria", { lvl: levelCm!.toFixed(1), state: t(`state.${state}`) }) : t("g.ariaNone")} style={{ width: "100%", height: "auto", direction: "ltr" }}>
        <defs>
          <clipPath id="tube"><rect x={tubeX} y={top} width={tubeW} height={bottom - top} rx="12" /></clipPath>
          <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8E9CC9" stopOpacity="0.95" />
            <stop offset="1" stopColor="#3E4A5B" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        {/* sensor */}
        <rect x={tubeX - 8} y="14" width={tubeW + 16} height="30" rx="8" fill="var(--c-slate)" />
        <circle cx={tubeX + 14} cy="29" r="8" fill="none" stroke="#C9CED6" strokeWidth="2" />
        <circle cx={tubeX + tubeW - 14} cy="29" r="8" fill="none" stroke="#C9CED6" strokeWidth="2" />
        <rect x={tubeX + 10} y="44" width={tubeW - 20} height="8" rx="2" fill="var(--c-slate)" />

        {/* zones + tube */}
        <g clipPath="url(#tube)">
          {bands.map((b) => (
            <rect key={b.from} x={tubeX} y={yOf(b.to)} width={tubeW} height={Math.max(0, yOf(b.from) - yOf(b.to) - 1)} fill={b.c} />
          ))}
          {has && (
            <g style={{ transform: `translateY(${ySurface}px)`, transition: "transform 0.6s cubic-bezier(.3,.7,.2,1)" }}>
              <g className="wave" style={{ transform: "translateX(0)" }}>
                <path d={wave(tubeW)} transform={`translate(${tubeX - 10},-6)`} fill="url(#water)" />
              </g>
              <rect x={tubeX} y="0" width={tubeW} height={bottom} fill="url(#water)" />
            </g>
          )}
        </g>
        <rect x={tubeX} y={top} width={tubeW} height={bottom - top} rx="12" fill="none" stroke="#D5D9E0" strokeWidth="1.5" />

        {/* sensor beam: distance from sensor to water */}
        {has && (
          <>
            <line x1={tubeX + tubeW / 2} y1="52" x2={tubeX + tubeW / 2} y2={ySurface} stroke="var(--text-2)" strokeWidth="1.25" strokeDasharray="3 4" />
            <path d={`M${tubeX + tubeW / 2 - 5} ${ySurface - 8} L${tubeX + tubeW / 2} ${ySurface} L${tubeX + tubeW / 2 + 5} ${ySurface - 8}`} fill="none" stroke="var(--text-2)" strokeWidth="1.25" />
          </>
        )}
        <text x={tubeX - 10} y="92" textAnchor="end" fontSize="12" fill="var(--ink-2)">{t("g.reads")}</text>
        <text x={tubeX - 10} y="116" textAnchor="end" fontSize="24" fontWeight="700" fill="var(--text)" className="num">
          {distanceCm !== null ? distanceCm.toFixed(1) : "–"}<tspan fontSize="13" fill="var(--ink-2)" dx="3">cm</tspan>
        </text>
        <text x={tubeX - 10} y="132" textAnchor="end" fontSize="12" fill="var(--ink-2)">{t("g.down")}</text>

        {/* alert marks */}
        {marks.map((m) => (
          <g key={m.label}>
            <line x1={tubeX - 4} x2={tubeX + tubeW + 22} y1={yOf(m.cm)} y2={yOf(m.cm)} stroke={m.c} strokeWidth="1.5" strokeDasharray="4 3" />
            <text x={tubeX + tubeW + 28} y={yOf(m.cm) + 4} fontSize="12" fontWeight="600" fill={m.c}>{m.label} {m.cm}</text>
          </g>
        ))}
        <text x={tubeX + tubeW + 28} y={bottom + 4} fontSize="12" fill="var(--text-2)">{t("g.bottom")}</text>

        {/* current level pill */}
        {has && (
          <g style={{ transform: `translateY(${pillY}px)`, transition: "transform 0.6s cubic-bezier(.3,.7,.2,1)" }}>
            <line x1={tubeX - 4} x2={tubeX} y1="0" y2="0" stroke={color} strokeWidth="3" />
            <text x={tubeX - 10} y="-4" textAnchor="end" fontSize="12" fill="var(--ink-2)">{t("g.now")}</text>
            <text x={tubeX - 10} y="24" textAnchor="end" fontSize="30" fontWeight="700" fill={color} className="num">
              {levelCm!.toFixed(1)}<tspan fontSize="14" fill="var(--ink-2)" dx="3">cm</tspan>
            </text>
          </g>
        )}

        {/* forecast marker */}
        {forecast30 !== null && has && rising && (
          <g style={{ transform: `translateY(${yOf(forecast30)}px)`, transition: "transform 0.6s" }}>
            <path d={`M${tubeX + tubeW + 3} 0 l-9 -6 v12 z`} fill="none" stroke="var(--forecast)" strokeWidth="2" />
            <text x={tubeX + tubeW + 8} y="-9" fontSize="11.5" fontWeight="600" fill="var(--forecast)">{t("g.in30", { v: forecast30.toFixed(1) })}</text>
          </g>
        )}

        {/* scale ticks */}
        {[0, 10, 20, 30, 40].filter((v) => v <= max).map((v) => (
          <g key={v}>
            <line x1={tubeX + tubeW} x2={tubeX + tubeW - 6} y1={yOf(v)} y2={yOf(v)} stroke="#FFFFFF" strokeOpacity="0.8" strokeWidth="1" />
            <text x={tubeX + tubeW - 9} y={yOf(v) - 3} textAnchor="end" fontSize="10" fill="var(--text-2)">{v}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
