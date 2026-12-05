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
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
            <path d="M15 3 C15 3 5 14 5 20 a10 10 0 0 0 20 0 C25 14 15 3 15 3z" fill="#0e7c9b" />
            <path d="M8 19.5 q3.5 -3 7 0 t7 0" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span className="brand-name">DrainGuard <span>AI</span></span>
        </div>
        {site && <div className="site-meta"><b>{site.name}</b><small>{site.region} · {site.lat.toFixed(4)}, {site.lon.toFixed(4)}</small></div>}
        <div className="spacer" />
        <span className="live-pill"><span className={`dot ${conn}`} />{connText}</span>
        {sim?.running && <span className="tag" style={{ marginLeft: 0 }}>Simulator: {sim.scenario}</span>}
        <button className="btn" onClick={() => setTools(true)}>Tools and settings</button>
      </header>

      {!site ? (
        <div className="panel empty" style={{ marginTop: 40 }}><b>{error ? "Cannot reach the server" : "Loading"}</b>{error ? "Check that the API service is running." : ""}</div>
      ) : (
        <>
          <section className="hero">
            <Gauge site={site} levelCm={live?.level_cm ?? null} distanceCm={live?.distance_cm ?? null} state={live?.state ?? "normal"}
              forecast30={f30} rising={(live?.rise_rate_cm_min ?? 0) >= 0.05} deviceId={device} />
            <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              <div className="panel">
                <div className="situation">
                  <div>
                    <h1>{text.head}</h1>
                    <p>{text.sub}</p>
                  </div>
                  {live && <StateBadge state={live.state} />}
                </div>
                <div style={{ height: 14 }} />
              </div>
              <LevelChart site={site} points={readings?.points ?? []} forecast={forecast} range={range} onRange={setRange} nowMs={nowMs} />
            </div>
          </section>

          <Kpis live={live} site={site} signal={data?.signal} />

          <section className="cols-2">
            <ForecastPanel live={live} forecast={forecast} site={site} />
            <RainPanel rain={data?.rain} />
          </section>

          <section className="cols-3">
            <DevicesPanel devices={data?.devices ?? []} selected={device} onSelect={setPicked} />
            <AlertsPanel alerts={alerts} />
          </section>
        </>
      )}
      {tools && site && <ToolsDrawer site={site} sim={sim} device={device} onClose={() => setTools(false)} />}
    </main>
  );
}
