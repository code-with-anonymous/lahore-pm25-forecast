import type { FeatureGroup, ModelKey, Season } from "./types";

export const UNIT = "µg/m³";
const PKT_MS = 5 * 3600 * 1000; // Pakistan Standard Time, UTC+5, no DST

export const num = (v: number | null | undefined, d = 1) =>
  v == null || Number.isNaN(v) ? "–" : v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (v: number | null | undefined, d = 1) => (v == null ? "–" : `${(v * 100).toFixed(d)}%`);
export const signed = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;

/** epoch ms -> PKT wall-clock parts */
export function pktParts(ms: number) {
  const d = new Date(ms + PKT_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours() };
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = MON;
export function fmtDate(ms: number) { const p = pktParts(ms); return `${p.d} ${MON[p.m]} ${p.y}`; }
export function fmtDateTime(ms: number) { const p = pktParts(ms); return `${p.d} ${MON[p.m]} ${p.y}, ${String(p.h).padStart(2, "0")}:00`; }
export function fmtMonthYear(ms: number) { const p = pktParts(ms); return `${MON[p.m]} ${p.y}`; }
/** "YYYY-MM-DD" + hour -> ISO origin string in PKT, as the API expects */
export const originIso = (date: string, hour: number) => `${date}T${String(hour).padStart(2, "0")}:00:00+05:00`;
export const isoToMs = (iso: string) => new Date(iso).getTime();
export const dayToMs = (ymd: string) => new Date(`${ymd}T00:00:00+05:00`).getTime();
export function msToYmd(ms: number) { const p = pktParts(ms); return `${p.y}-${String(p.m + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`; }

export const MODEL_LABEL: Record<ModelKey, string> = {
  persistence: "Persistence", mean24: "24 h mean", snaive_weekly: "Weekly seasonal-naive",
  ridge_A: "Ridge · A", ridge_B: "Ridge · B", ridge_C: "Ridge · C",
  lgbm_A: "LightGBM · A", lgbm_B: "LightGBM · B", lgbm_C: "LightGBM · C",
};
// Persistence is a neutral reference; model families take validated categorical hues, feature sets are ordinal steps.
export const MODEL_COLOR: Record<ModelKey, string> = {
  persistence: "#8b929c", mean24: "#b3b9c1", snaive_weekly: "#c9ced4",
  ridge_A: "#f4a786", ridge_B: "#ef8657", ridge_C: "#d4541f",
  lgbm_A: "#86b6ef", lgbm_B: "#5598e7", lgbm_C: "#1c5cab",
};
export const FSET_LABEL = {
  A: "A · PM2.5 history + calendar",
  B: "B · A + past weather (ERA5)",
  C: "C · B + archived weather forecasts (JMA GSM)",
};

export const SEASON_LABEL: Record<Season, string> = {
  winter: "Winter (Nov–Feb)", pre_monsoon: "Pre-monsoon (Mar–Jun)", monsoon: "Monsoon (Jul–Sep)", post_monsoon: "Post-monsoon (Oct)",
};
export const SEASON_SHORT: Record<Season, string> = { winter: "Winter", pre_monsoon: "Pre-monsoon", monsoon: "Monsoon", post_monsoon: "Post-monsoon" };
export const SEASON_COLOR: Record<Season, string> = { winter: "#2a78d6", pre_monsoon: "#eda100", monsoon: "#1baf7a", post_monsoon: "#eb6834" };
export const SEASON_ORDER: Season[] = ["winter", "pre_monsoon", "monsoon", "post_monsoon"];

export const GROUP_COLOR: Record<FeatureGroup, string> = {
  "PM2.5 history": "#2a78d6", "past weather": "#eb6834", "forecast weather": "#1baf7a", calendar: "#eda100",
};
export const GROUP_ORDER: FeatureGroup[] = ["PM2.5 history", "calendar", "past weather", "forecast weather"];

const VAR: Record<string, string> = {
  temperature_2m: "temperature", relative_humidity_2m: "humidity", dew_point_2m: "dew point", wind_speed_10m: "wind speed",
  precipitation: "precipitation", pressure_msl: "pressure", cloud_cover: "cloud cover", u10: "east–west wind", v10: "north–south wind",
};
/** Readable label for a model feature name (e.g. "C__fc_wind_speed_10m_mean24"). */
export function featureLabel(raw: string): string {
  const f = raw.includes("__") ? raw.split("__")[1] : raw;
  let m: RegExpMatchArray | null;
  if ((m = f.match(/^pm_lag(\d+)$/))) return m[1] === "0" ? "PM2.5 now (at forecast time)" : `PM2.5 ${m[1]} h earlier`;
  if ((m = f.match(/^pm_mean(\d+)$/))) return `PM2.5 mean, last ${m[1]} h`;
  if ((m = f.match(/^pm_(max|min|std)24$/))) return `PM2.5 ${{ max: "max", min: "min", std: "variability" }[m[1]]}, last 24 h`;
  if (f === "pm_diff24") return "PM2.5 change vs 24 h earlier";
  if (f === "pm_nobs24") return "Valid PM2.5 hours, last 24 h";
  if ((m = f.match(/^(hour|dow|doy)_(sin|cos)$/))) return `${{ hour: "Hour of day", dow: "Day of week", doy: "Day of year" }[m[1]]} (${m[2]})`;
  if ((m = f.match(/^fc_(.+?)_(at|mean24)$/))) return `Forecast ${VAR[m[1]] ?? m[1]}${m[2] === "at" ? " at target hour" : ", target-day mean"}`;
  if (f === "fc_precip_sum24") return "Forecast precipitation, target day";
  if (f === "fc_ws_min24") return "Forecast minimum wind, target day";
  if (f === "fc_t_range24") return "Forecast day–night temperature range";
  if ((m = f.match(/^fc_(u|v)_mean24$/))) return `Forecast ${m[1] === "u" ? "east–west" : "north–south"} wind, target day`;
  if (f === "fc_dpress") return "Forecast pressure change";
  if ((m = f.match(/^w_(.+?)_lag(\d+)$/))) return `Past ${VAR[m[1]] ?? m[1]}, ${m[2]} h earlier`;
  if (f === "w_ws_mean24") return "Past wind speed, 24 h mean";
  if (f === "w_t_mean24") return "Past temperature, 24 h mean";
  if ((m = f.match(/^w_precip_sum(\d+)$/))) return `Past precipitation, last ${m[1]} h`;
  if (f === "w_dpress24") return "Past pressure change, 24 h";
  if (f === "w_t_range24") return "Past day–night temperature range";
  if ((m = f.match(/^w_(.+)$/))) return `Current ${VAR[m[1]] ?? m[1]}`;
  return f;
}

/** Ticks on the 1st of every `step`-th month (PKT) between two instants. */
export function monthTicks(startMs: number, endMs: number, step = 1): number[] {
  const p = pktParts(startMs);
  let y = p.y, m = p.m + (p.d > 1 || p.h > 0 ? 1 : 0);
  const out: number[] = [];
  for (;;) {
    if (m > 11) { y += Math.floor(m / 12); m %= 12; }
    const ms = dayToMs(`${y}-${String(m + 1).padStart(2, "0")}-01`);
    if (ms > endMs) return out;
    if (((y * 12 + m) % step) === 0) out.push(ms);
    m += 1;
  }
}
export const fmtMonthTick = (v: number) => { const p = pktParts(v); return `${MON[p.m]} ${String(p.y).slice(2)}`; };
export const fmtYearTick = (v: number) => String(pktParts(v).y);
