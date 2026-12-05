"use client";
import { useEffect, useMemo, useState } from "react";
import Gauge from "@/components/Gauge";
import LevelChart from "@/components/LevelChart";
import ToolsDrawer from "@/components/ToolsDrawer";
import { AlertsPanel, DevicesPanel, ForecastPanel, Kpis, RainPanel, StateBadge, describe } from "@/components/Panels";
import { ago, useAlerts, useForecast, useOverview, useReadings, useSim } from "@/lib/api";

export default function Dashboard() {
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState("30m");
  const [tools, setTools] = useState(false);
  const { data, error } = useOverview(picked);
  const device = picked ?? data?.primary_device ?? null;
  const { data: readings } = useReadings(device, range);
  const { data: forecast } = useForecast(device);
  const { data: alerts } = useAlerts();
  const { data: sim } = useSim();
  const [tick, setTick] = useState(0);
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 1000); return () => clearInterval(i); }, []);

  const site = data?.site;
  const live = data?.live ?? null;
  const nowMs = data ? new Date(data.now).getTime() : Date.now();
  const f30 = useMemo(() => {
    if (!forecast?.ready) return null;
    const t0 = new Date(forecast.points[0].t).getTime();
    return forecast.points.reduce((b, p) => (Math.abs((new Date(p.t).getTime() - t0) / 60000 - 30) < Math.abs((new Date(b.t).getTime() - t0) / 60000 - 30) ? p : b)).median;
  }, [forecast]);

  const lastAge = live ? (Date.now() - new Date(live.last_reading).getTime()) / 1000 : null;
  void tick;
  const conn = error ? "off" : lastAge === null ? "stale" : lastAge < 15 ? "live" : lastAge < 60 ? "stale" : "off";
  const connText = error ? "Cannot reach the server" : lastAge === null ? "Waiting for data" : conn === "live" ? "Live" : `Last reading ${ago(live!.last_reading)}`;
  const text = site ? describe(live, site, data?.signal) : { head: "Connecting…", sub: "" };

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <svg width="22" height="22" viewBox="0 0 30 30" aria-hidden>
              <path d="M15 3 C15 3 5 14 5 20 a10 10 0 0 0 20 0 C25 14 15 3 15 3z" fill="var(--c-slate)" />
              <path d="M8 19.5 q3.5 -3 7 0 t7 0" fill="none" stroke="var(--c-amber)" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-name">DrainGuard <span>AI</span></span>
        </div>
        {site && <div className="site-meta"><b>{site.name}</b><small>{site.region} · {site.lat.toFixed(4)}, {site.lon.toFixed(4)}</small></div>}
        <div className="spacer" />
        <span className="live-pill"><span className={`dot ${conn}`} />{connText}</span>
        {sim?.running && <span className="tag" style={{ marginLeft: 0, padding: "5px 12px" }}>Simulator: {sim.scenario}</span>}
        <button className="btn" onClick={() => setTools(true)}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
          Tools and settings
        </button>
      </header>

      {!site ? (
        <div className="panel empty" style={{ marginTop: 24 }}><b>{error ? "Cannot reach the server" : "Loading"}</b>{error ? "Check that the API service is running." : ""}</div>
      ) : (
        <>
          <section className="bento">
            <div className="span-3 row-2 stack">
              <Gauge site={site} levelCm={live?.level_cm ?? null} distanceCm={live?.distance_cm ?? null} state={live?.state ?? "normal"}
                forecast30={f30} rising={(live?.rise_rate_cm_min ?? 0) >= 0.05} deviceId={device} />
            </div>
            <div className="panel span-9">
              <div className="situation">
                <div>
                  <div className="eyebrow">Current situation</div>
                  <h1>{text.head}</h1>
                  <p>{text.sub}</p>
                </div>
                {live && <StateBadge state={live.state} />}
              </div>
            </div>
            <div className="span-9 stack">
              <LevelChart site={site} points={readings?.points ?? []} forecast={forecast} range={range} onRange={setRange} nowMs={nowMs} />
            </div>
          </section>

          <Kpis live={live} site={site} signal={data?.signal} points={readings?.points ?? []} />

          <section className="bento">
            <div className="span-7 stack"><ForecastPanel live={live} forecast={forecast} site={site} /></div>
            <div className="span-5 stack"><RainPanel rain={data?.rain} /></div>
            <div className="span-7 stack"><DevicesPanel devices={data?.devices ?? []} selected={device} onSelect={setPicked} /></div>
            <div className="span-5 stack"><AlertsPanel alerts={alerts} /></div>
          </section>
        </>
      )}
      {tools && site && <ToolsDrawer site={site} sim={sim} device={device} onClose={() => setTools(false)} />}
    </main>
  );
}
