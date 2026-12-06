"use client";
import { useEffect, useState } from "react";
import { mutate } from "swr";
import { Site, SimStatus, post, put } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export default function ToolsDrawer({ site, sim, device, onClose }: { site: Site; sim: SimStatus | undefined; device: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState<Site>(site);
  const [scenario, setScenario] = useState("storm");
  const [extra, setExtra] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (k: keyof Site, v: string) => setForm({ ...form, [k]: k === "name" || k === "region" ? v : Number(v) });
  const num = (k: keyof Site, label: string, hint?: string, step = "any") => (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} type="number" step={step} value={form[k] as number} onChange={(e) => set(k, e.target.value)} />
      {hint && <small>{hint}</small>}
    </div>
  );

  const save = async () => {
    try {
      await put("/api/site", { ...form, id: undefined });
      mutate((k: unknown) => typeof k === "string" && k.startsWith("/api/"));
      setMsg({ ok: true, text: t("t.saved") });
    } catch (e) {
      setMsg({ ok: false, text: t("t.notSaved") });
    }
  };
  const calibrate = async () => {
    if (!device) return;
    try {
      const s = (await post(`/api/site/calibrate?device=${device}`)) as Site;
      setForm(s);
      mutate((k: unknown) => typeof k === "string" && k.startsWith("/api/"));
      setMsg({ ok: true, text: t("t.cal.ok", { h: s.mount_height_cm }) });
    } catch (e) {
      let text = t("t.cal.fail");
      try { text = JSON.parse((e as Error).message).detail ?? text; } catch { /* keep default */ }
      setMsg({ ok: false, text });
    }
  };
  const simStart = async () => { await post("/api/simulator/start", { scenario, extra_devices: extra }); mutate("/api/simulator"); };
  const simStop = async () => { await post("/api/simulator/stop"); mutate("/api/simulator"); };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={t("t.title")}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>{t("t.title")}</h2><button className="btn small" onClick={onClose}>{t("t.close")}</button>
        </div>

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>{t("t.cal.title")}</h2>
        <p style={{ color: "var(--ink-2)", marginTop: 4 }}>{t("t.cal.text")}</p>
        <div style={{ marginTop: 12 }}><button className="btn primary" onClick={calibrate} disabled={!device}>{t("t.cal.button")}</button></div>
        {msg && <p className={msg.ok ? "ok-msg" : "err"}>{msg.text}</p>}

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>{t("t.sim.title")}</h2>
        <p style={{ color: "var(--ink-2)", marginTop: 4 }}>{t("t.sim.text")}</p>
        <div className="field">
          <label htmlFor="scn">{t("t.sim.scenario")}</label>
          <select id="scn" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {Object.keys(sim?.scenarios ?? { storm: "", flash: "", calm: "" }).map((k) => <option key={k} value={k}>{t(`t.sim.${k}`)}</option>)}
          </select>
        </div>
        <label style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
          <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} /> {t("t.sim.extra")}
        </label>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button className="btn primary" onClick={simStart}>{sim?.running ? t("t.sim.restart") : t("t.sim.start")}</button>
          {sim?.running && <button className="btn" onClick={simStop}>{t("t.sim.stop")}</button>}
        </div>
        {sim?.running && <p className="ok-msg">{t("t.sim.running", { name: t(`t.sim.${sim.scenario}`), m: Math.floor(sim.elapsed_s / 60), s: sim.elapsed_s % 60 })}</p>}

        <div className="sep" />
        <h2 style={{ fontSize: 17, marginTop: 14 }}>{t("t.site.title")}</h2>
        <div className="field"><label htmlFor="name">{t("t.site.name")}</label><input id="name" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
        <div className="field"><label htmlFor="region">{t("t.site.area")}</label><input id="region" value={form.region} onChange={(e) => set("region", e.target.value)} /></div>
        <div className="grid2">{num("lat", t("t.site.lat"))}{num("lon", t("t.site.lon"))}</div>
        {num("mount_height_cm", t("t.mount"), t("t.mount.hint"))}
        <div className="grid2">
          {num("channel_width_cm", t("t.width"))}
          {num("channel_slope", t("t.slope"), t("t.slope.hint"), "0.0005")}
        </div>
        {num("manning_n", t("t.manning"), t("t.manning.hint"), "0.001")}
        <div className="grid2">
          {num("thr_watch_cm", t("t.thrWatch"))}
          {num("thr_warning_cm", t("t.thrWarning"))}
        </div>
        {num("thr_danger_cm", t("t.thrDanger"))}
        <label style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "flex-start", cursor: "pointer" }}>
          <input type="checkbox" checked={form.object_guard} onChange={(e) => setForm({ ...form, object_guard: e.target.checked })} style={{ marginTop: 4 }} />
          <span>
            <b>{t("t.guard")}</b> {form.object_guard ? t("t.on") : t("t.off")}
            <small style={{ display: "block", color: "var(--ink-2)" }}>
              {t("t.guard.text")}
            </small>
          </span>
        </label>
        {form.object_guard && num("max_rise_cm_min", t("t.maxRise"), t("t.maxRise.hint"))}
        <div style={{ marginTop: 16 }}><button className="btn primary" onClick={save}>{t("t.save")}</button></div>
        {msg && <p className={msg.ok ? "ok-msg" : "err"}>{msg.text}</p>}
      </aside>
    </>
  );
}
