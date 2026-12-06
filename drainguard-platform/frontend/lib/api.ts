import useSWR from "swr";

export type State = "normal" | "watch" | "warning" | "danger";

export interface Site {
  id: number; name: string; region: string; lat: number; lon: number;
  mount_height_cm: number; channel_width_cm: number; channel_slope: number; manning_n: number;
  thr_watch_cm: number; thr_warning_cm: number; thr_danger_cm: number; max_rise_cm_min: number; object_guard: boolean;
}
export interface DeviceSummary {
  id: string; name: string; kind: string; simulated: boolean;
  status: "online" | "stale" | "offline"; last_seen: string | null; health_pct: number;
  samples_last_5min: number; level_cm: number | null; distance_cm: number | null; state: State;
}
export interface Live {
  device_id: string; distance_cm: number; raw_distance_cm: number; signal_age_s: number; level_cm: number; level_pct_of_danger: number;
  flow_lps: number; rise_rate_cm_min: number; state: State; risk: number;
  risk_parts: { level: number; rise_rate: number; eta: number; rain: number };
  confidence: number | null;
  eta_warning_min: number | null; eta_danger_min: number | null;
  eta_warning_range: [number | null, number | null] | null;
  eta_danger_range: [number | null, number | null] | null;
  peak_distance_cm_24h: number | null; min_distance_cm_24h: number | null; peak_level_cm_24h: number;
  avg_distance_cm_1h: number | null; peak_distance_cm_1h: number | null;
  samples_24h: number; last_reading: string;
  drain?: { bankfull_cm: number; capacity_pct: number; flow_full_lps: number; flow_capacity_pct: number; freeboard_cm: number };
}
export interface Rain {
  available: boolean; source: string;
  hours: { time: string; mm: number; prob: number }[];
  next3h_mm: number; next3h_max_prob: number;
}
export interface Signal {
  last_raw_cm: number | null; last_flag: string; last_at: string; ok_of_last_30: number; of: number; median_raw_cm: number | null;
}
export interface Overview {
  now: string; site: Site; devices: DeviceSummary[]; primary_device: string | null;
  live: Live | null; rain?: Rain; signal?: Signal;
}
export interface ReadingPoint {
  t: string; level: number; level_min: number; level_max: number; distance: number | null; flow?: number;
}
export interface Readings { device: string; range: string; bucket_s: number; points: ReadingPoint[]; faults: number; total: number }
export interface ForecastPoint { t: string; median: number; low: number; high: number }
export interface Forecast { ready: boolean; points: ForecastPoint[]; rise_rate_cm_min?: number; sigma_cm?: number; confidence?: number }
export interface Alert {
  id: number; device_id: string; kind: "level" | "forecast" | "device"; severity: "info" | State;
  title: string; message: string; created_at: string; updated_at: string; eta_at: string | null;
  active: boolean; acknowledged: boolean; resolved_at: string | null;
}
export interface RegionState {
  code: string; name: string; has_data: boolean; sites: number; sensors: number; online: number;
  level_cm: number; state: State; risk: number; flow_lps: number; capacity_pct: number; flow_capacity_pct: number;
  eta_danger_min: number | null; alerts_24h: number; active_alerts: number; peak_level_24h: number;
  volume_24h_m3: number; rain_next3h_mm: number; simulated: number;
  points: { id: string | null; name: string; region: string; lat: number; lon: number; state: State; level_cm: number | null;
    flow_lps: number | null; risk: number; simulated: boolean }[];
}
export interface HourRow { t: string; level_max: number; level_avg: number; flow_avg_lps: number; volume_m3: number; alerts: number; samples: number }
export interface Regions {
  now: string; states: RegionState[]; hourly: Record<string, HourRow[]>;
  totals: { states_total: number; states_monitored: number; sites: number; sensors: number; online: number; max_risk: number;
    worst_state: string | null; flow_lps: number; alerts_24h: number; active_alerts: number; volume_24h_m3: number; simulated_sensors: number };
  simulation: { running: boolean; scenario: string };
}
export interface SimStatus { running: boolean; scenario: string; extra_devices: boolean; elapsed_s: number; scenarios: Record<string, string> }

const fetcher = (url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });

export const useOverview = (device?: string | null) =>
  useSWR<Overview>(`/api/overview${device ? `?device=${device}` : ""}`, fetcher, { refreshInterval: 1000 });
export const useReadings = (device: string | null | undefined, range: string) =>
  useSWR<Readings>(device ? `/api/readings?device=${device}&range=${range}` : null, fetcher, { refreshInterval: range === "6h" || range === "24h" ? 10000 : 1500 });
export const useForecast = (device: string | null | undefined) =>
  useSWR<Forecast>(device ? `/api/forecast?device=${device}` : null, fetcher, { refreshInterval: 2500 });
export const useAlerts = () => useSWR<Alert[]>("/api/alerts?limit=30", fetcher, { refreshInterval: 3000 });
export const useSim = () => useSWR<SimStatus>("/api/simulator", fetcher, { refreshInterval: 3000 });
export const useRegions = (on = true) => useSWR<Regions>(on ? "/api/regions" : null, fetcher, { refreshInterval: 4000 });
export const useNotify = () => useSWR<Record<string, boolean>>("/api/notify/status", fetcher);

export async function post(url: string, body?: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
export async function put(url: string, body: unknown) {
  const r = await fetch(url, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export const STATE_LABEL: Record<State, string> = { normal: "Normal", watch: "Watch", warning: "Warning", danger: "Danger" };
export const STATE_COLOR: Record<State, string> = { normal: "var(--ok)", watch: "var(--watch)", warning: "var(--warn)", danger: "var(--danger)" };

const tz = "Asia/Kuala_Lumpur";
export const fmtTime = (iso: string | number | Date | null | undefined, secs = true) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: secs ? "2-digit" : undefined, hour12: false }).format(new Date(iso)) : "–";
export const ago = (iso: string | null | undefined, now = Date.now()) => {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  return s < 5 ? "just now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};
