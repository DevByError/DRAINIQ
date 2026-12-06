"use client";
/* Demo button in the top bar: start a scenario in one click, see that it is running, stop it.
   Same simulator as Tools → Simulator, just easy to find for judges and mentors. */
import { useEffect, useRef, useState } from "react";
import { mutate } from "swr";
import { post, type SimStatus } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

const ORDER = ["storm", "flash", "calm"] as const;

export default function DemoMenu({ sim }: { sim: SimStatus | undefined }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const running = !!sim?.running;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const refresh = () => { mutate("/api/simulator"); mutate("/api/regions"); mutate((k) => typeof k === "string" && k.startsWith("/api/overview")); };
  const start = async (scenario: string) => {
    setBusy(true); setOpen(false);
    try { await post("/api/simulator/start", { scenario, extra_devices: false }); refresh(); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true); setOpen(false);
    try { await post("/api/simulator/stop"); refresh(); } finally { setBusy(false); }
  };
  const el = sim?.elapsed_s ?? 0;
  const clock = `${Math.floor(el / 60)}:${String(el % 60).padStart(2, "0")}`;

  return (
    <div className="lang demo" ref={root}>
      <button className={`btn demo-btn ${running ? "on" : ""}`} aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((o) => !o)}>
        {running ? <span className="dot live" /> : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" /></svg>
        )}
        <span>{running ? t("demo.running", { name: t(`t.sim.${sim!.scenario}`) }) : t("demo.button")}</span>
        {running && <span className="demo-clock num" dir="ltr">{clock}</span>}
        <svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div className={`lang-menu demo-menu ${open ? "open" : ""}`} role="menu">
        <div className="demo-h">{t("demo.pick")}</div>
        {ORDER.map((k) => (
          <button key={k} role="menuitem" tabIndex={open ? 0 : -1} className={running && sim?.scenario === k ? "sel" : ""} onClick={() => start(k)}>
            <span className={`demo-ico ${k}`} aria-hidden />
            <span className="demo-txt"><b>{t(`t.sim.${k}`)}</b><small>{t(`demo.${k}.desc`)}</small></span>
          </button>
        ))}
        {running && (
          <button role="menuitem" tabIndex={open ? 0 : -1} className="demo-stop" onClick={stop}>
            <span className="demo-ico stop" aria-hidden />
            <span className="demo-txt"><b>{t("demo.stop")}</b><small>{t("demo.stop.desc")}</small></span>
          </button>
        )}
      </div>
    </div>
  );
}
