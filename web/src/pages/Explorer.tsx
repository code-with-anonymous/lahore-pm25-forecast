import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, ErrorBar, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import { CalendarClock, CircleAlert, History, Server, WifiOff } from "lucide-react";
import { Badge, Callout, Card, ChartCard, DataTable, ErrorState, LegendItem, LegendSwatch, Loading, PageHeader, Section, Segmented, cx } from "../components/ui";
import { AXIS, ChartTip, GRID } from "../components/chart";
import { api, ApiError } from "../lib/api";
import { ARCHIVE } from "../lib/config";
import { useData } from "../lib/data";
import { dayToMs, fmtDate, fmtDateTime, fmtMonthTick, isoToMs, MODEL_COLOR, MODEL_LABEL, monthTicks, msToYmd, num, originIso, pktParts, UNIT } from "../lib/format";
import { HORIZONS, type Horizon, type ObsHourly, type PredictResponse, type TestHourly } from "../lib/types";

const H = 3600_000;
const ALL_PRESETS = [
  { label: "Severe smog · Nov 2024", date: "2024-11-12", hour: 8, note: "hold-out test" },
  { label: "Winter · Jan 2025", date: "2025-01-02", hour: 8, note: "hold-out test" },
  { label: "Monsoon · Aug 2024", date: "2024-08-01", hour: 12, note: "hold-out test" },
  { label: "Winter · Dec 2023", date: "2023-12-20", hour: 8, note: "in training data" },
];
// Archive mode only has the saved hold-out test run, so it offers test-window dates only.
const PRESETS = ALL_PRESETS.filter((p) => !ARCHIVE || p.note === "hold-out test");
const MIN_DATE = ARCHIVE ? "2024-07-01" : "2019-05-30", MAX_DATE = "2025-02-15";

type Source = "api" | "archive";
interface HorizonResult { h: Horizon; res?: PredictResponse; source?: Source; error?: string }

/** Archived hold-out prediction for an origin (same frozen models as the API; identical values). */
function fromArchive(th: TestHourly | null, originMs: number, h: Horizon): PredictResponse | null {
  const s = th?.[String(h)];
  if (!s) return null;
  const off = Math.round((originMs - isoToMs(s.t0)) / H);
  let lo = 0, hi = s.offset_h.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (s.offset_h[mid] === off) {
      const f = s.lgbm_C[mid], l = s.lo[mid], u = s.hi[mid], p = s.persistence[mid];
      if (f == null || l == null || u == null || p == null) return null;
      return {
        origin: new Date(originMs).toISOString(), target_time: new Date(originMs + h * H).toISOString(), horizon: h,
        pm25_forecast: f, interval_80: { lower: l, upper: u, nominal_coverage: 0.8 }, persistence: p,
        observed_at_target: s.y[mid], period: "hold-out test (out-of-sample)", caveats: [],
      };
    }
    if (s.offset_h[mid] < off) lo = mid + 1; else hi = mid - 1;
  }
  return null;
}

function archiveRow(th: TestHourly | null, originMs: number, h: Horizon) {
  const s = th?.[String(h)];
  if (!s) return null;
  const i = s.offset_h.indexOf(Math.round((originMs - isoToMs(s.t0)) / H));
  return i < 0 ? null : { y: s.y[i], persistence: s.persistence[i], ridge_C: s.ridge_C[i], lgbm_A: s.lgbm_A[i], lgbm_C: s.lgbm_C[i], lo: s.lo[i], hi: s.hi[i] };
}

function obsAt(obs: ObsHourly | null, ms: number): number | null {
  if (!obs) return null;
  const i = Math.round((ms - isoToMs(obs.t0)) / H);
  return i >= 0 && i < obs.pm25.length ? obs.pm25[i] : null;
}

export default function Explorer() {
  const [params, setParams] = useSearchParams();
  const date = params.get("date") ?? PRESETS[0].date;
  const hour = Number(params.get("hour") ?? PRESETS[0].hour);
  const setOrigin = (d: string, h: number) => setParams({ date: d, hour: String(h) }, { replace: true });
  const originMs = isoToMs(originIso(date, hour));

  const obs = useData("obs_hourly");
  const th = useData("test_hourly");
  const summary = useData("summary");
  const [apiUp, setApiUp] = useState<boolean | null>(null);
  const [results, setResults] = useState<HorizonResult[] | null>(null);

  useEffect(() => {
    if (ARCHIVE) return;
    const ac = new AbortController();
    api.health(ac.signal).then((r) => setApiUp(r.status === "ok")).catch(() => setApiUp(false));
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (th.loading) return;
    const ac = new AbortController();
    setResults(null);
    if (ARCHIVE) {
      setResults(HORIZONS.map((h) => {
        const res = fromArchive(th.data, originMs, h);
        return res ? { h, res, source: "archive" as const }
          : { h, error: "No saved forecast for this hour: it is a sensor gap or outside the hold-out test window (1 Jul 2024 – 18 Feb 2025)." };
      }));
      return;
    }
    Promise.all(HORIZONS.map(async (h): Promise<HorizonResult> => {
      try {
        return { h, res: await api.predict(originIso(date, hour), h, ac.signal), source: "api" };
      } catch (e) {
        if (ac.signal.aborted) return { h };
        const unreachable = e instanceof ApiError && (!e.fromApi || (e.status ?? 0) >= 500);
        const arch = unreachable ? fromArchive(th.data, originMs, h) : null;
        if (arch) return { h, res: arch, source: "archive" };
        return { h, error: e instanceof Error ? e.message : String(e) };
      }
    })).then((r) => { if (!ac.signal.aborted) setResults(r); });
    return () => ac.abort();
  }, [date, hour, originMs, th.loading, th.data]);

  const inTest = summary.data ? originMs >= dayToMs(summary.data.design.test_start) && originMs + 72 * H <= isoToMs(summary.data.span.last_valid) + H : false;
  const originObs = obsAt(obs.data, originMs);
  const nearestValid = useMemo(() => {
    if (!obs.data || originObs != null) return null;
    for (let k = 1; k < 24 * 200; k++) for (const s of [1, -1]) {
      const ms = originMs + s * k * H;
      if (obsAt(obs.data, ms) != null) return ms;
    }
    return null;
  }, [obs.data, originObs, originMs]);

  return (
    <>
      <PageHeader eyebrow="Forecast Explorer" title="Replay a forecast from the archive"
        lead={ARCHIVE
          ? <>Pick a forecast time in the hold-out test period (1 Jul 2024 – 18 Feb 2025). You see the predictions the frozen models made
            in the single official test run for 24, 48 and 72 hours later, next to what the monitor actually recorded.</>
          : <>Pick a forecast time between May 2019 and February 2025. The frozen models predict PM2.5 24, 48 and 72 hours later,
            and you can compare each prediction with what the monitor actually recorded.</>}>
        <div className="mt-6 max-w-3xl">
          <Callout kind="warning" title="Historical demonstration, not a live forecast">
            The Lahore monitor stopped reporting on 18 Feb 2025, so forecasts can only be replayed for archived dates. Dates before
            1 Jul 2024 were part of the training data: a good result there is not evidence of skill. Only the hold-out test period
            (1 Jul 2024 – 18 Feb 2025) shows genuine out-of-sample performance.
          </Callout>
        </div>
      </PageHeader>

      <Section>
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="date" className="block text-sm font-medium text-ink">Forecast issued on</label>
              <input id="date" type="date" min={MIN_DATE} max={MAX_DATE} value={date}
                onChange={(e) => e.target.value && setOrigin(e.target.value, hour)}
                className="mt-1 rounded-xl border border-line bg-white px-3 py-2 text-sm tabular text-ink shadow-sm" />
            </div>
            <div>
              <label htmlFor="hour" className="block text-sm font-medium text-ink">at (Pakistan time)</label>
              <select id="hour" value={hour} onChange={(e) => setOrigin(date, Number(e.target.value))}
                className="mt-1 rounded-xl border border-line bg-white px-3 py-2 text-sm tabular text-ink shadow-sm">
                {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{String(i).padStart(2, "0")}:00</option>)}
              </select>
            </div>
            <div className="ml-auto flex items-center gap-2 text-sm">
              {ARCHIVE ? <Badge tone="sky"><History className="h-3.5 w-3.5" aria-hidden />Archive mode: saved test-run results</Badge>
                : apiUp === null ? <Badge>Checking API…</Badge> : apiUp
                ? <Badge tone="leaf"><Server className="h-3.5 w-3.5" aria-hidden />Forecasting API connected</Badge>
                : <Badge tone="amber"><WifiOff className="h-3.5 w-3.5" aria-hidden />API offline: archived test results only</Badge>}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="self-center text-xs font-medium uppercase tracking-wide text-ink-3">Try</span>
            {PRESETS.map((p) => (
              <button key={p.label} type="button" onClick={() => setOrigin(p.date, p.hour)}
                className={cx("rounded-full border px-3 py-1.5 text-sm transition-colors",
                  p.date === date && p.hour === hour ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-ink-4")}>
                {p.label} <span className="opacity-70">· {p.note}</span>
              </button>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
            <CalendarClock className="h-4 w-4 text-leaf" aria-hidden />
            Forecast time <strong className="font-semibold text-ink">{fmtDateTime(originMs)}</strong>
            {summary.data && <Badge tone={inTest ? "leaf" : "neutral"}>{inTest ? "Hold-out test period" : originMs >= dayToMs(summary.data.design.test_start) ? "Near end of record" : "Training period"}</Badge>}
            {obs.data && originObs != null && <span className="text-ink-3">· PM2.5 at that hour: {num(originObs, 0)} {UNIT}</span>}
          </p>
          {obs.data && originObs == null && (
            <p className="mt-2 text-sm text-amber">
              No valid PM2.5 reading at this hour (sensor gap), so the models cannot run here.{" "}
              {nearestValid && <button type="button" className="font-semibold underline" onClick={() => setOrigin(msToYmd(nearestValid), pktParts(nearestValid).h)}>
                Jump to nearest valid hour ({fmtDateTime(nearestValid)})</button>}
            </p>
          )}
        </Card>

        {/* results */}
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {!results ? HORIZONS.map((h) => <Card key={h} className="p-6"><Loading label={`Forecasting +${h} h…`} className="min-h-48" /></Card>)
            : results.map((r) => <ForecastCard key={r.h} r={r} />)}
        </div>
        {ARCHIVE && (
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-3"><History className="h-4 w-4" aria-hidden />
            Archive edition: no server runs here. Forecasts are read from the saved hold-out test run of the frozen models (the same values the
            API returns; checked with src/verify.py).</p>
        )}
        {!ARCHIVE && results?.some((r) => r.source === "archive") && (
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-3"><History className="h-4 w-4" aria-hidden />
            API unreachable: showing the archived hold-out predictions of the same frozen models (identical values).</p>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <ContextChart obs={obs.data} obsError={obs.error} originMs={originMs} results={results} />
          <HorizonChart results={results} />
        </div>

        <div className="mt-6">
          <ModelComparison th={th.data} thError={th.error} originMs={originMs} />
        </div>
      </Section>

      <TestTimeline onPick={(ms) => setOrigin(msToYmd(ms), pktParts(ms).h)} />
    </>
  );
}

function ForecastCard({ r }: { r: HorizonResult }) {
  if (r.error || !r.res) {
    return (
      <Card className="p-6">
        <p className="font-serif text-2xl font-semibold text-ink">+{r.h} h</p>
        <div className="mt-4"><ErrorState title="No forecast for this time" message={r.error ?? "Unavailable"} /></div>
      </Card>
    );
  }
  const x = r.res, y = x.observed_at_target;
  const scale = Math.max(x.interval_80.upper, y ?? 0, x.persistence, x.pm25_forecast) * 1.08;
  const pos = (v: number) => `${Math.min(100, (v / scale) * 100)}%`;
  const inside = y != null && y >= x.interval_80.lower && y <= x.interval_80.upper;
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-serif text-2xl font-semibold text-ink">+{r.h} h</p>
          <p className="text-sm text-ink-3">for {fmtDateTime(isoToMs(x.target_time))}</p>
        </div>
        <Badge tone={x.period.startsWith("hold-out") ? "leaf" : "neutral"}>{x.period.startsWith("hold-out") ? "Out-of-sample" : x.period.startsWith("development") ? "In training data" : "After test window"}</Badge>
      </div>
      <p className="mt-5 text-sm text-ink-3">LightGBM · C forecast</p>
      <p className="text-4xl font-semibold tracking-tight tabular text-ink">{num(x.pm25_forecast, 0)} <span className="text-base font-normal text-ink-3">{UNIT}</span></p>
      <p className="mt-1 text-sm text-ink-2">80% range <span className="font-medium tabular text-ink">{num(x.interval_80.lower, 0)} – {num(x.interval_80.upper, 0)}</span></p>

      {/* interval graphic */}
      <div className="relative mt-5 h-10" aria-hidden>
        <div className="absolute inset-x-0 top-4 h-2 rounded-full bg-line-2" />
        <div className="absolute top-3 h-4 rounded-md bg-band" style={{ left: pos(x.interval_80.lower), width: `calc(${pos(x.interval_80.upper)} - ${pos(x.interval_80.lower)})` }} />
        <div className="absolute top-1.5 h-7 w-[3px] -translate-x-1/2 rounded bg-s-lgbm" style={{ left: pos(x.pm25_forecast) }} />
        <div className="absolute top-3 h-4 w-4 -translate-x-1/2 rotate-45 border-2 border-s-persist bg-white" style={{ left: pos(x.persistence) }} />
        {y != null && <div className="absolute top-2.5 h-5 w-5 -translate-x-1/2 rounded-full border-[3px] border-ink bg-white" style={{ left: pos(y) }} />}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="flex items-center gap-1.5 text-ink-2"><span className="h-3 w-3 rounded-full border-[3px] border-ink" aria-hidden />Observed</dt>
        <dd className="text-right font-semibold tabular text-ink">{y == null ? "not recorded" : `${num(y, 0)}`}</dd>
        <dt className="flex items-center gap-1.5 text-ink-2"><span className="h-2.5 w-2.5 rotate-45 border-2 border-s-persist" aria-hidden />Persistence</dt>
        <dd className="text-right tabular text-ink-2">{num(x.persistence, 0)}</dd>
        {y != null && <>
          <dt className="text-ink-2">Model error</dt><dd className="text-right tabular text-ink">{num(Math.abs(x.pm25_forecast - y), 0)}</dd>
          <dt className="text-ink-2">Persistence error</dt><dd className="text-right tabular text-ink-2">{num(Math.abs(x.persistence - y), 0)}</dd>
        </>}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line-2 pt-3">
        {y != null && (inside ? <Badge tone="leaf">Observed inside the 80% range</Badge> : <Badge tone="amber">Observed outside the range</Badge>)}
        <Badge>{r.source === "api" ? "Source: API" : "Source: saved test run"}</Badge>
      </div>
    </Card>
  );
}

function ContextChart({ obs, obsError, originMs, results }: { obs: ObsHourly | null; obsError: string | null; originMs: number; results: HorizonResult[] | null }) {
  const start = originMs - 5 * 24 * H, end = originMs + 76 * H;
  const series = useMemo(() => {
    if (!obs) return [];
    const out: { t: number; obs: number | null }[] = [];
    for (let ms = start; ms <= end; ms += H) out.push({ t: ms, obs: obsAt(obs, ms) });
    return out;
  }, [obs, start, end]);
  const pts = (results ?? []).filter((r) => r.res).map((r) => ({
    t: isoToMs(r.res!.target_time), f: r.res!.pm25_forecast, err: [r.res!.pm25_forecast - r.res!.interval_80.lower, r.res!.interval_80.upper - r.res!.pm25_forecast],
  }));
  const persist = results?.find((r) => r.res)?.res?.persistence;
  if (obsError) return <ChartCard title="Observed PM2.5 around this forecast"><ErrorState title="Hourly observations not available"
    message="This view needs web/public/data/obs_hourly.json, which is generated locally (hourly data is not committed)." hint={<>Run <code>python run.py webdata</code>.</>} /></ChartCard>;
  if (!obs) return <ChartCard title="Observed PM2.5 around this forecast"><Loading /></ChartCard>;
  return (
    <ChartCard title="Observed PM2.5 around this forecast"
      subtitle="Five days before the forecast time, and the 72 hours after it. Forecasts are shown with their 80% ranges."
      legend={<>
        <LegendItem color="#0f1b2d" label="Observed (hourly)" />
        <LegendSwatch color={MODEL_COLOR.lgbm_C} label="LightGBM · C forecast + 80% range" />
        <LegendItem color={MODEL_COLOR.persistence} label="Persistence (stays as now)" dashed />
      </>}
      footnote="Shaded: after the forecast time (the models did not see this). Gaps are missing readings.">
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <ReferenceArea x1={originMs} x2={end} fill="#eef0ec" fillOpacity={0.7} />
            <XAxis dataKey="t" type="number" scale="time" domain={[start, end]} {...AXIS}
              ticks={Array.from({ length: 9 }, (_, i) => start + i * 24 * H)} tickFormatter={(v: number) => fmtDate(v).replace(/ \d{4}$/, "")} />
            <YAxis {...AXIS} width={48} label={{ value: UNIT, angle: -90, position: "insideLeft", fill: "#66707f", fontSize: 11, dx: 10 }} />
            <Tooltip content={<ChartTip labelFormat={(l) => fmtDateTime(Number(l))} valueFormat={(v) => `${num(Number(v), 0)} ${UNIT}`} />} />
            <ReferenceLine x={originMs} stroke="#0f1b2d" strokeDasharray="4 3" label={{ value: "forecast issued", position: "insideTopLeft", fill: "#3d4a5c", fontSize: 11 }} />
            {persist != null && <ReferenceLine segment={[{ x: originMs, y: persist }, { x: originMs + 72 * H, y: persist }]} stroke={MODEL_COLOR.persistence} strokeDasharray="6 4" strokeWidth={2} />}
            <Line dataKey="obs" name="Observed" stroke="#0f1b2d" strokeWidth={1.6} dot={false} connectNulls={false} isAnimationActive={false} />
            <Scatter data={pts} dataKey="f" name="Forecast" fill={MODEL_COLOR.lgbm_C} shape="circle" isAnimationActive={false}>
              <ErrorBar dataKey="err" direction="y" width={8} strokeWidth={2} stroke={MODEL_COLOR.lgbm_C} />
            </Scatter>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function HorizonChart({ results }: { results: HorizonResult[] | null }) {
  const data = (results ?? []).filter((r) => r.res).map((r) => ({
    h: `+${r.h} h`, observed: r.res!.observed_at_target, forecast: r.res!.pm25_forecast, persistence: r.res!.persistence,
  }));
  const keys = [["observed", "Observed", "#0f1b2d"], ["forecast", "LightGBM · C", MODEL_COLOR.lgbm_C], ["persistence", "Persistence", MODEL_COLOR.persistence]] as const;
  return (
    <ChartCard title="Forecast horizon comparison" subtitle="Prediction, persistence and observation for each horizon."
      legend={keys.map(([, l, c]) => <LegendSwatch key={l} color={c} label={l} />)}
      table={<DataTable columns={["Horizon", "Observed", "LightGBM · C", "Persistence"]} rows={data.map((d) => [d.h, num(d.observed, 0), num(d.forecast, 0), num(d.persistence, 0)])} />}>
      <div className="h-72">
        {!results ? <Loading /> : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: -10, bottom: 0 }} barGap={2}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="h" {...AXIS} />
              <YAxis {...AXIS} width={44} />
              <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v) => v == null ? "–" : `${num(Number(v), 0)} ${UNIT}`} />} />
              {keys.map(([k, l, c]) => <Bar key={k} dataKey={k} name={l} fill={c} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </ChartCard>
  );
}

function ModelComparison({ th, thError, originMs }: { th: TestHourly | null; thError: string | null; originMs: number }) {
  if (thError) return <Callout kind="info" title="Model comparison needs local data">The per-hour test predictions (test_hourly.json) are generated locally by <code>python run.py webdata</code>.</Callout>;
  const rows = HORIZONS.map((h) => ({ h, r: archiveRow(th, originMs, h) }));
  if (!rows.some((x) => x.r)) {
    return <Callout kind="info" title="Model comparison is available for hold-out test dates">
      Ridge and LightGBM variants were all scored on the hold-out test period (1 Jul 2024 – 18 Feb 2025). Pick a date in that window
      (e.g. a preset) to compare them. Training-period dates only show the deployed LightGBM · C model.
    </Callout>;
  }
  const cols = ["persistence", "ridge_C", "lgbm_A", "lgbm_C"] as const;
  return (
    <ChartCard title="Model comparison at this forecast time (hold-out test)"
      subtitle="Each cell: prediction and absolute error vs the observation, in µg/m³. Lowest error per horizon is highlighted."
      footnote="A = PM2.5 history + calendar only; C = adds past weather and archived weather forecasts.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
            <th scope="col" className="py-2 pr-4 font-medium">Horizon</th><th scope="col" className="py-2 pr-4 font-medium">Observed</th>
            {cols.map((c) => <th key={c} scope="col" className="py-2 pr-4 font-medium">{MODEL_LABEL[c]}</th>)}
            <th scope="col" className="py-2 font-medium">80% range</th>
          </tr></thead>
          <tbody className="tabular">
            {rows.map(({ h, r }) => {
              if (!r) return <tr key={h} className="border-b border-line-2"><td className="py-2.5 pr-4 font-medium">+{h} h</td><td colSpan={6} className="py-2.5 text-ink-3">not in the test record</td></tr>;
              const errs = cols.map((c) => (r.y != null && r[c] != null ? Math.abs(r[c]! - r.y) : Infinity));
              const best = Math.min(...errs);
              return (
                <tr key={h} className="border-b border-line-2 last:border-0">
                  <td className="py-2.5 pr-4 font-medium text-ink">+{h} h</td>
                  <td className="py-2.5 pr-4 font-semibold text-ink">{num(r.y, 0)}</td>
                  {cols.map((c, i) => (
                    <td key={c} className={cx("py-2.5 pr-4", errs[i] === best && best < Infinity ? "font-semibold text-leaf" : "text-ink-2")}>
                      {num(r[c], 0)} <span className="text-xs text-ink-3">(±{num(errs[i], 0)})</span>
                    </td>
                  ))}
                  <td className="py-2.5 text-ink-2">{num(r.lo, 0)} – {num(r.hi, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

function TestTimeline({ onPick }: { onPick: (originMs: number) => void }) {
  const td = useData("test_daily");
  const [h, setH] = useState<Horizon>(24);
  const data = useMemo(() => {
    const s = td.data?.[String(h)];
    if (!s) return [];
    const t0 = dayToMs(s.start);
    return s.y.map((y, i) => ({ t: t0 + i * 24 * H, y, lgbm: s.lgbm_C[i], persist: s.persistence[i], band: s.lo[i] != null && s.hi[i] != null ? [s.lo[i], s.hi[i]] : null }));
  }, [td.data, h]);
  return (
    <Section className="bg-white" kicker="Historical forecast timeline" title="The whole hold-out test, day by day"
      intro="Daily averages of the hourly forecasts for the test period, against what was observed. Click a day to replay the forecast that targeted it.">
      {td.error ? <ErrorState message={td.error} /> : !td.data ? <Loading /> : (
        <ChartCard title={`Observed vs forecast, +${h} h, 1 Jul 2024 – 18 Feb 2025`}
          actions={<Segmented label="Forecast horizon" options={HORIZONS} value={h} onChange={setH} format={(v) => `${v} h`} />}
          legend={<>
            <LegendItem color="#0f1b2d" label="Observed" />
            <LegendItem color={MODEL_COLOR.lgbm_C} label="LightGBM · C" />
            <LegendItem color={MODEL_COLOR.persistence} label="Persistence" dashed />
            <LegendItem color="#cde2fb" label="80% range (daily mean of bounds)" band />
          </>}
          footnote={<><CircleAlert className="mr-1 inline h-3.5 w-3.5 text-alert" aria-hidden />Note November 2024: observed daily means reached 500–600 µg/m³ while forecasts stayed near 250–300, the episode under-prediction described under Performance.</>}>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}
                onClick={(s) => { const l = Number(s?.activeLabel); if (Number.isFinite(l)) onPick(l + 8 * H - h * H); }} className="cursor-pointer">
                <CartesianGrid {...GRID} />
                <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} {...AXIS}
                  ticks={data.length ? monthTicks(data[0].t, data[data.length - 1].t) : []} tickFormatter={fmtMonthTick} />
                <YAxis {...AXIS} width={48} />
                <Tooltip content={<ChartTip labelFormat={(l) => fmtDate(Number(l))}
                  valueFormat={(v) => Array.isArray(v) ? `${num(v[0], 0)} – ${num(v[1], 0)}` : `${num(Number(v), 0)} ${UNIT}`} />} />
                <Area dataKey="band" name="80% range" stroke="none" fill="#cde2fb" fillOpacity={0.8} isAnimationActive={false} connectNulls={false} />
                <Line dataKey="persist" name="Persistence" stroke={MODEL_COLOR.persistence} strokeDasharray="5 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Line dataKey="lgbm" name="LightGBM · C" stroke={MODEL_COLOR.lgbm_C} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="y" name="Observed" stroke="#0f1b2d" strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      )}
    </Section>
  );
}
