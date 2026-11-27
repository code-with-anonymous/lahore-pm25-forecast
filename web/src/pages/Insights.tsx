import { useMemo } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, ErrorBar, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import { Callout, Card, ChartCard, DataTable, ErrorState, Gate, LegendItem, LegendSwatch, Loading, PageHeader, Section, StatTile, cx } from "../components/ui";
import { AXIS, ChartTip, GRID } from "../components/chart";
import { useData } from "../lib/data";
import { dayToMs, fmtDate, fmtYearTick, isoToMs, MONTHS, monthTicks, num, pct, SEASON_COLOR, SEASON_LABEL, SEASON_ORDER, SEASON_SHORT, UNIT } from "../lib/format";
import type { Climatology, Season, SeriesDaily, Summary } from "../lib/types";

const DAY = 86400000;
const m2s = (design: Summary["design"]) => Object.fromEntries(Object.entries(design.seasons).flatMap(([s, ms]) => ms.map((m) => [m, s as Season])));

export default function Insights() {
  const clim = useData("climatology");
  const daily = useData("series_daily");
  const summary = useData("summary");
  const all = { data: clim.data && daily.data && summary.data ? { c: clim.data, d: daily.data, s: summary.data } : null,
    error: clim.error ?? daily.error ?? summary.error, loading: clim.loading || daily.loading || summary.loading };

  return (
    <>
      <PageHeader eyebrow="Air Quality Insights" title="Six years of Lahore's PM2.5, in context"
        lead="Patterns in the quality-controlled hourly record from the US Consulate monitor, 23 May 2019 – 18 Feb 2025. Only valid observations are used; nothing is imputed for these summaries." />
      <Gate state={all}>{({ c, d, s }) => <Body c={c} d={d} s={s} />}</Gate>
    </>
  );
}

function Body({ c, d, s }: { c: Climatology; d: SeriesDaily; s: Summary }) {
  const total = c.by_season.reduce((a, x) => a + x.n, 0);
  const overall = c.by_season.reduce((a, x) => a + x.mean * x.n, 0) / total;
  const S = Object.fromEntries(c.by_season.map((x) => [x.season, x])) as Record<Season, Climatology["by_season"][number]>;
  const thr = s.episode_threshold_test[0];
  return (
    <>
      <Section>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Average PM2.5, all valid hours" value={num(overall, 0)} sub={`${UNIT} · ${total.toLocaleString()} hours`} />
          <StatTile label="Winter average (Nov–Feb)" accent="sky" value={num(S.winter.mean, 0)} sub={`${UNIT} · median ${num(S.winter.p50, 0)}`} />
          <StatTile label="Monsoon average (Jul–Sep)" accent="leaf" value={num(S.monsoon.mean, 0)} sub={`${UNIT} · ${num(S.winter.mean / S.monsoon.mean, 1)}× lower than winter`} />
          <StatTile label="Highest hourly reading" accent="amber" value={num(s.audit.max, 0)} sub={`${UNIT}, a winter smog episode`} />
        </div>
        <div className="mt-6"><DailyRecord d={d} s={s} thr={thr} /></div>
      </Section>

      <Section className="bg-white" kicker="Seasonality" title="Winter builds it up, the monsoon washes it out"
        intro="Cold, still winter air traps emissions near the ground; monsoon rain and mixing clear them. The spread within a season is as striking as the difference between seasons.">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <MonthlyChart c={c} s={s} />
          <div className="grid gap-3">
            {SEASON_ORDER.map((k) => {
              const x = S[k];
              return (
                <Card key={k} className="p-4">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink"><span className="h-3 w-3 rounded-[3px]" style={{ background: SEASON_COLOR[k] }} aria-hidden />{SEASON_LABEL[k]}</p>
                    <p className="text-sm tabular text-ink-3">{x.n.toLocaleString()} h</p>
                  </div>
                  <RangeBar x={x} max={500} color={SEASON_COLOR[k]} />
                  <p className="mt-1 text-xs tabular text-ink-3">mean {num(x.mean, 0)} · median {num(x.p50, 0)} · 90th pct {num(x.p90, 0)} {UNIT}</p>
                </Card>
              );
            })}
          </div>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <DiurnalChart c={c} />
          <Histogram c={c} thr={thr} />
        </div>
      </Section>

      <Section kicker="The full record" title="Month by month, year by year"
        intro="Each cell is one calendar month. Left: mean PM2.5 of valid hours. Right: share of the month's hours with a valid reading. Blank cells had no usable data.">
        <div className="grid gap-6 lg:grid-cols-2">
          <Heatmap c={c} kind="mean" />
          <Heatmap c={c} kind="completeness" />
        </div>
      </Section>

      <Section className="bg-white" kicker="High-pollution episodes" title="The days that matter most, and are hardest to forecast"
        intro={<>An episode hour is one whose PM2.5 is at or above the 90th percentile of the training data: about {thr} {UNIT} for
          the hold-out test. These hours carry the largest health burden and the largest forecast errors.</>}>
        <Episodes d={d} s={s} thr={thr} />
      </Section>

      <Section kicker="Data quality" title="What the raw record looked like before cleaning"
        intro="Sensor records are never perfect. The audit found missing-value codes, a stuck sensor, implausible values and long outages, all reported rather than hidden.">
        <DataQuality s={s} />
      </Section>
    </>
  );
}

function RangeBar({ x, max, color }: { x: { p10: number; p25: number; p50: number; p75: number; p90: number }; max: number; color: string }) {
  const p = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="relative mt-3 h-5" aria-hidden>
      <div className="absolute inset-x-0 top-2 h-1 rounded bg-line-2" />
      <div className="absolute top-2 h-1 rounded" style={{ left: p(x.p10), width: `calc(${p(x.p90)} - ${p(x.p10)})`, background: color, opacity: 0.35 }} />
      <div className="absolute top-0.5 h-4 rounded" style={{ left: p(x.p25), width: `calc(${p(x.p75)} - ${p(x.p25)})`, background: color, opacity: 0.8 }} />
      <div className="absolute top-0 h-5 w-[3px] -translate-x-1/2 rounded bg-ink" style={{ left: p(x.p50) }} />
    </div>
  );
}

function DailyRecord({ d, s, thr }: { d: SeriesDaily; s: Summary; thr: number }) {
  const t0 = dayToMs(d.start);
  const data = useMemo(() => d.mean.map((v, i) => ({ t: t0 + i * DAY, v })), [d, t0]);
  const end = t0 + (d.mean.length - 1) * DAY;
  const gapStart = isoToMs(s.audit.longest_gap_start), gapEnd = gapStart + s.audit.longest_gap_h * 3600000;
  return (
    <ChartCard title="Daily mean PM2.5, May 2019 – February 2025"
      subtitle="Each winter peaks far above the rest of the year. Gaps are days without valid readings."
      legend={<><LegendItem color="#0f1b2d" label="Daily mean" /><LegendItem color="#b42f2f" label={`Episode threshold (~${thr} ${UNIT})`} dashed /><LegendItem color="#eef0ec" label="Longest outage (2022)" band /></>}
      footnote="Source: US Diplomatic Post, Lahore (StateAir) via OpenAQ; quality-controlled valid hours only.">
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <ReferenceArea x1={gapStart} x2={gapEnd} fill="#eef0ec" label={{ value: "monitor outage", position: "insideTop", fill: "#66707f", fontSize: 11 }} />
            <XAxis dataKey="t" type="number" scale="time" domain={[t0, end]} ticks={monthTicks(t0, end, 12)} tickFormatter={fmtYearTick} {...AXIS} />
            <YAxis {...AXIS} width={48} />
            <ReferenceLine y={thr} stroke="#b42f2f" strokeDasharray="5 4" />
            <Tooltip content={<ChartTip labelFormat={(l) => fmtDate(Number(l))} valueFormat={(v) => `${num(Number(v), 0)} ${UNIT}`} />} />
            <Line dataKey="v" name="Daily mean" stroke="#0f1b2d" strokeWidth={1.2} dot={false} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function MonthlyChart({ c, s }: { c: Climatology; s: Summary }) {
  const ms = m2s(s.design);
  const data = c.by_month.map((x) => ({ ...x, name: MONTHS[x.month - 1], iqr: [x.p25, x.p75], whisk: [x.p50 - x.p10, x.p90 - x.p50], season: ms[x.month] }));
  return (
    <ChartCard title="PM2.5 by calendar month"
      subtitle="Bars: middle 50% of hourly values (25th–75th percentile). Whiskers: 10th–90th percentile. Dot: median."
      legend={SEASON_ORDER.map((k) => <LegendSwatch key={k} color={SEASON_COLOR[k]} label={SEASON_SHORT[k]} />)}
      table={<DataTable columns={["Month", "Mean", "Median", "25–75th pct", "10–90th pct", "Hours"]}
        rows={data.map((x) => [x.name, num(x.mean, 0), num(x.p50, 0), `${num(x.p25, 0)}–${num(x.p75, 0)}`, `${num(x.p10, 0)}–${num(x.p90, 0)}`, x.n.toLocaleString()])} />}>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="name" {...AXIS} />
            <YAxis {...AXIS} width={48} />
            <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v) => Array.isArray(v) ? `${num(v[0], 0)}–${num(v[1], 0)} ${UNIT}` : `${num(Number(v), 0)} ${UNIT}`} />} />
            <Bar dataKey="iqr" name="25–75th percentile" radius={4} maxBarSize={30} isAnimationActive={false}>
              {data.map((x) => <Cell key={x.month} fill={SEASON_COLOR[x.season]} fillOpacity={0.75} />)}
            </Bar>
            <Scatter dataKey="p50" name="Median" fill="#0f1b2d" isAnimationActive={false}>
              <ErrorBar dataKey="whisk" direction="y" width={0} stroke="#66707f" strokeWidth={1.2} />
            </Scatter>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function DiurnalChart({ c }: { c: Climatology }) {
  return (
    <ChartCard title="Daily cycle: winter vs monsoon"
      subtitle="Average PM2.5 by hour of day (Pakistan time). Winter nights trap pollution; afternoon mixing dilutes it."
      legend={<><LegendItem color={SEASON_COLOR.winter} label="Winter" /><LegendItem color={SEASON_COLOR.monsoon} label="Monsoon" /></>}
      table={<DataTable columns={["Hour", "Winter", "Monsoon"]} rows={c.diurnal.map((x) => [`${String(x.hour).padStart(2, "0")}:00`, num(x.winter, 0), num(x.monsoon, 0)])} />}>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={c.diurnal} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="hour" {...AXIS} ticks={[0, 3, 6, 9, 12, 15, 18, 21]} tickFormatter={(h: number) => `${String(h).padStart(2, "0")}h`} />
            <YAxis {...AXIS} width={44} />
            <Tooltip content={<ChartTip labelFormat={(l) => `${String(l).padStart(2, "0")}:00`} valueFormat={(v) => `${num(Number(v), 0)} ${UNIT}`} />} />
            <Line dataKey="winter" name="Winter" stroke={SEASON_COLOR.winter} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="monsoon" name="Monsoon" stroke={SEASON_COLOR.monsoon} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function Histogram({ c, thr }: { c: Climatology; thr: number }) {
  const data = c.histogram.counts.map((n, i) => ({ x: c.histogram.edges[i], label: `${c.histogram.edges[i]}–${c.histogram.edges[i + 1]}`, n, share: n / c.histogram.n }));
  const above = data.filter((x) => x.x >= 275).reduce((a, x) => a + x.n, 0) / c.histogram.n;
  return (
    <ChartCard title="How often each level occurs"
      subtitle={<>Distribution of all valid hourly readings, in 25 {UNIT} bins. The long right tail is the smog episodes.</>}
      footnote={<>About {pct(above, 0)} of hours are at or above 275 {UNIT}; readings above 1000 are counted in the last bin.</>}>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -6, bottom: 0 }} barCategoryGap={1}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="x" {...AXIS} ticks={[0, 100, 200, 300, 400, 500, 600, 800]} type="number" domain={[0, 1000]} />
            <YAxis {...AXIS} width={52} tickFormatter={(v: number) => v.toLocaleString()} />
            <ReferenceLine x={thr} stroke="#b42f2f" strokeDasharray="5 4" label={{ value: "episode threshold", position: "insideTopRight", fill: "#b42f2f", fontSize: 11 }} />
            <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip labelFormat={(l) => `${l}–${Number(l) + 25} ${UNIT}`} valueFormat={(v, it) => `${Number(v).toLocaleString()} h (${pct(Number(it.payload?.share), 1)})`} />} />
            <Bar dataKey="n" name="Hours" fill="#2a78d6" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

const BLUES = ["#e6f0fb", "#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
const GREENS = ["#eef0ec", "#d3ebe1", "#a9d8c4", "#6fbf9d", "#2f9a73", "#127a5b"];
function Heatmap({ c, kind }: { c: Climatology; kind: "mean" | "completeness" }) {
  const years = Array.from(new Set(c.year_month.map((x) => x.ym.slice(0, 4))));
  const get = (y: string, m: number) => c.year_month.find((x) => x.ym === `${y}-${String(m).padStart(2, "0")}`);
  const color = (v: number | null | undefined, comp: number) => {
    if (kind === "completeness") return GREENS[Math.min(GREENS.length - 1, Math.floor(comp * (GREENS.length - 1) + 0.0001))];
    if (v == null || comp < 0.2) return null;
    return BLUES[Math.min(BLUES.length - 1, Math.floor(v / 50))];
  };
  const stops = kind === "mean" ? BLUES.map((b, i) => [b, `${i * 50}${i === BLUES.length - 1 ? "+" : ""}`]) : GREENS.map((g, i) => [g, `${Math.round((i / (GREENS.length - 1)) * 100)}%`]);
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="text-base font-semibold text-ink">{kind === "mean" ? "Monthly mean PM2.5" : "Data completeness"}</h3>
      <p className="mt-1 text-sm text-ink-3">{kind === "mean" ? `µg/m³; months with < 20% valid hours left blank` : "share of hours with a valid reading"}</p>
      <div className="relative mt-4 overflow-x-auto">
        <table className="w-full min-w-[460px] border-separate border-spacing-1 text-[11px]">
          <thead><tr><th className="w-10" />{MONTHS.map((m) => <th key={m} scope="col" className="font-medium text-ink-3">{m.slice(0, 1)}<span className="sr-only">{m.slice(1)}</span></th>)}</tr></thead>
          <tbody>
            {years.map((y) => (
              <tr key={y}>
                <th scope="row" className="pr-1 text-right font-medium text-ink-3">{y}</th>
                {MONTHS.map((_, i) => {
                  const r = get(y, i + 1);
                  const bg = r ? color(r.mean, r.completeness) : null;
                  const val = r ? (kind === "mean" ? (r.completeness >= 0.2 ? num(r.mean, 0) : "") : `${Math.round(r.completeness * 100)}`) : "";
                  const dark = kind === "mean" ? (r?.mean ?? 0) >= 200 : (r?.completeness ?? 0) >= 0.8;
                  return (
                    <td key={i} title={r ? `${MONTHS[i]} ${y}: mean ${num(r.mean, 0)} µg/m³, ${pct(r.completeness, 0)} complete` : "outside record"}
                      className={cx("h-8 rounded-md text-center tabular", r ? "" : "bg-transparent", dark ? "text-white" : "text-ink-2")}
                      style={{ background: bg ?? (r ? "repeating-linear-gradient(45deg,#f1f3ef 0 4px,#e3e6e1 4px 6px)" : "transparent") }}>
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1 text-[11px] text-ink-3">
        {stops.map(([col, lab]) => <span key={lab} className="inline-flex items-center gap-1 pr-1"><span className="h-3 w-4 rounded-sm" style={{ background: col }} />{lab}</span>)}
      </div>
    </Card>
  );
}

function Episodes({ d, s, thr }: { d: SeriesDaily; s: Summary; thr: number }) {
  const metrics = useData("metrics");
  const t0 = dayToMs(d.start);
  const winters = useMemo(() => {
    const out: Record<string, { days: number; valid: number }> = {};
    d.mean.forEach((v, i) => {
      const dt = new Date(t0 + i * DAY + 5 * 3600000), m = dt.getUTCMonth() + 1, y = dt.getUTCFullYear();
      if (![11, 12, 1, 2].includes(m)) return;
      const k = m >= 11 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;
      out[k] ??= { days: 0, valid: 0 };
      if (v != null) { out[k].valid += 1; if (v >= thr) out[k].days += 1; }
    });
    return Object.entries(out).map(([k, v]) => ({ winter: k, ...v }));
  }, [d, t0, thr]);
  const ep = metrics.data?.test_episodes.filter((r) => r.model === "lgbm_C");
  const epPersist = metrics.data?.test_episodes.filter((r) => r.model === "persistence" && r.episode === "episode");
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <ChartCard title="Winter days with a daily mean above the threshold"
        subtitle={<>Number of days per winter (Nov–Feb) whose daily mean PM2.5 was ≥ {thr} {UNIT}. Hatched seasons had little data.</>}
        table={<DataTable columns={["Winter", "Days ≥ threshold", "Days with data"]} rows={winters.map((w) => [w.winter, w.days, w.valid])} />}
        footnote={`Adequately covered winters (≥ 80% complete): ${s.seasons_adequate.winter.map((w) => w.replace("winter ", "")).join(", ")}.`}>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={winters} margin={{ top: 16, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="winter" {...AXIS} />
              <YAxis {...AXIS} allowDecimals={false} />
              <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v, it) => `${v} days (of ${it.payload?.valid} with data)`} />} />
              <Bar dataKey="days" name="Days above threshold" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}
                label={{ position: "top", fill: "#3d4a5c", fontSize: 11 }}>
                {winters.map((w) => <Cell key={w.winter} fill={s.seasons_adequate.winter.includes(`winter ${w.winter}`) ? "#2a78d6" : "#9ec5f4"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
      <Card className="p-5 sm:p-6">
        <h3 className="text-base font-semibold text-ink">How the models do in episodes (hold-out test)</h3>
        {!metrics.data ? <Loading /> : metrics.error ? <ErrorState message={metrics.error} /> : (
          <>
            <DataTable columns={["Horizon", "Episode hours", "LightGBM · C bias", "Persistence bias", "Bias outside episodes"]}
              rows={[24, 48, 72].map((h) => {
                const e = ep!.find((r) => r.horizon === h && r.episode === "episode")!, n = ep!.find((r) => r.horizon === h && r.episode === "non_episode")!;
                const p = epPersist!.find((r) => r.horizon === h)!;
                return [`${h} h`, `${e.n} (${pct(e.n / (e.n + n.n), 0)})`, `${num(e.bias, 0)}`, `${num(p.bias, 0)}`, `${num(n.bias, 0)}`];
              })} />
            <Callout kind="critical" className="mt-4" title="Episodes are systematically under-predicted">
              Negative bias means the forecast is too low. In episode hours the models predict far below what happens, by more than
              persistence does, while outside episodes the bias is small. See Performance for the error breakdown.
            </Callout>
          </>
        )}
      </Card>
    </div>
  );
}

function DataQuality({ s }: { s: Summary }) {
  const inv = s.cleaning.invalid;
  const gaps = Object.entries(s.audit.gap_counts).map(([k, v]) => ({ k, v }));
  const comp = [
    { k: "Counting “−999” codes as data (wrong)", v: s.naive_completeness, c: "#c9ced4" },
    { k: "Valid readings (after audit)", v: s.audit.completeness_overall, c: "#127a5b" },
    { k: "After cleaning faults", v: s.cleaning.valid_obs_frac, c: "#127a5b" },
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5 sm:p-6 lg:col-span-1">
        <h3 className="text-base font-semibold text-ink">Completeness: the trap</h3>
        <p className="mt-1 text-sm text-ink-3">The raw files contain {s.audit.sentinel_minus999.toLocaleString()} readings of exactly −999, a missing-value code.</p>
        <ul className="mt-4 space-y-3">
          {comp.map((x) => (
            <li key={x.k}>
              <div className="flex justify-between text-sm"><span className="text-ink-2">{x.k}</span><span className="font-semibold tabular text-ink">{pct(x.v, 1)}</span></div>
              <div className="mt-1 h-2 rounded-full bg-line-2"><div className="h-2 rounded-full" style={{ width: `${x.v * 100}%`, background: x.c }} /></div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-2">That is {num(s.cleaning.valid_hours / 8766, 1)} years of valid hours across a {num(s.audit.span_years, 1)}-year span.</p>
      </Card>
      <ChartCard title="Gaps by length" subtitle="Runs of consecutive missing hours. Only gaps of ≤ 3 h are interpolated, and only for model inputs."
        table={<DataTable columns={["Gap length", "Count"]} rows={gaps.map((g) => [g.k, g.v])} />}
        footnote={`Longest gap: ${num(s.audit.longest_gap_h / 24, 0)} days, from ${fmtDate(isoToMs(s.audit.longest_gap_start))}.`}>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={gaps} margin={{ top: 16, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="k" {...AXIS} />
              <YAxis {...AXIS} />
              <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip />} />
              <Bar dataKey="v" name="Gaps" fill="#66707f" radius={[4, 4, 0, 0]} maxBarSize={40} label={{ position: "top", fill: "#3d4a5c", fontSize: 11 }} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
      <Card className="p-5 sm:p-6">
        <h3 className="text-base font-semibold text-ink">Readings removed as faults</h3>
        <dl className="mt-4 space-y-3 text-sm">
          {[["Negative values (non-physical)", inv.negative ?? 0], ["Days with implausibly low means (< 10 µg/m³ in fault episodes)", inv.low_day ?? 0],
            ["Stuck sensor (same value ≥ 24 h)", inv.stuck ?? 0], ["Duplicate timestamps", s.audit.dup_timestamps]].map(([k, v]) => (
            <div key={String(k)} className="flex justify-between gap-4 border-b border-line-2 pb-2 last:border-0"><dt className="text-ink-2">{k}</dt><dd className="font-semibold tabular text-ink">{Number(v).toLocaleString()} h</dd></div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-ink-3">Short gaps interpolated for inputs: {s.cleaning.interpolated_hours.toLocaleString()} hours. Forecast targets always use real observations.</p>
      </Card>
    </div>
  );
}
