import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, BookOpen, Brain, CircleCheck, CloudSun, Database, Eraser, FlaskConical, Gauge, Layers, Lock, ShieldCheck, Target, TriangleAlert } from "lucide-react";
import HeroArt from "../components/HeroArt";
import { Badge, Callout, Card, ChartCard, Container, DataTable, LegendSwatch, Section, StatTile } from "../components/ui";
import { AXIS, ChartTip, GRID } from "../components/chart";
import { useData } from "../lib/data";
import { MODEL_COLOR, MODEL_LABEL, num, pct, UNIT } from "../lib/format";
import type { Metrics, ModelKey, TestRow } from "../lib/types";
import { HORIZONS } from "../lib/types";

const t = (m: Metrics, h: number, model: ModelKey) => m.test.find((r) => r.horizon === h && r.model === model) as TestRow;

export default function Home() {
  const series = useData("series_daily");
  const metrics = useData("metrics");
  const summary = useData("summary");
  const clim = useData("climatology");
  const iv = useData("intervals");
  const m = metrics.data, s = summary.data;
  const winter = clim.data?.by_season.find((x) => x.season === "winter");
  const monsoon = clim.data?.by_season.find((x) => x.season === "monsoon");
  const best72 = m ? t(m, 72, "lgbm_C") : null;
  const epi24 = m?.test_episodes.find((r) => r.horizon === 24 && r.model === "lgbm_C" && r.episode === "episode");

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-line bg-gradient-to-b from-white via-white to-canvas">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-[radial-gradient(closest-side,#e3f2ec,transparent)]" aria-hidden />
        <Container className="relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:py-20">
          <div>
            <div className="flex flex-wrap gap-2">
              <Badge tone="leaf">Independent applied ML study</Badge>
              <Badge>Lahore, Pakistan · 2019–2025</Badge>
            </div>
            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[2.85rem] xl:text-[3.2rem]">
              Understanding Lahore's Air.<br /><span className="text-leaf">Forecasting What Comes Next.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
              Machine-learning models that predict fine-particle pollution (PM2.5) 24, 48 and 72 hours ahead at Lahore's US Consulate
              monitor, using recent pollution and archived weather forecasts, evaluated honestly on data they never saw.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/explorer" className="inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-ink-2">
                Explore Forecasts <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/methodology" className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink-4">
                <BookOpen className="h-4 w-4" aria-hidden /> Explore Research
              </Link>
            </div>
            <p className="mt-5 text-sm text-ink-3">Historical demonstration on archived data: the monitor stopped reporting in February 2025.</p>
          </div>
          <Card className="p-3 sm:p-4"><HeroArt series={series.data} /></Card>
        </Container>
      </section>

      {/* 30-second summary */}
      <Section kicker="In 30 seconds" title="What this project is and isn't">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="The problem" accent="amber" value={winter ? `${num(winter.mean, 0)}` : "–"}
            sub={<>{UNIT} average PM2.5 in winter, vs {monsoon ? num(monsoon.mean, 0) : "–"} in the monsoon (2019–2025 valid hours).</>} />
          <StatTile label="What it predicts" accent="sky" value="24 · 48 · 72 h"
            sub="Hourly PM2.5 at one reference monitor, one model per horizon, with an 80% prediction range." />
          <StatTile label="Best hold-out result" accent="leaf" value={best72 ? pct(best72.skill_mae) : "–"}
            sub={<>lower mean absolute error than persistence at 72 h (LightGBM with weather forecasts).</>} />
          <StatTile label="What it cannot do" accent="alert" value="Not live"
            sub={<>No forecasts after Feb 2025, and severe smog is under-predicted by ~{epi24 ? num(-epi24.bias, 0) : "–"} {UNIT} on average (24 h).</>} />
        </div>
      </Section>

      {/* Problem */}
      <Section className="bg-white" kicker="Why it matters" title="Lahore's air changes with the seasons, and with the weather"
        intro={<>PM2.5 are particles smaller than 2.5 micrometres that penetrate deep into the lungs. In Lahore they peak each winter,
          when cold, still air traps emissions near the ground. Knowing a few days ahead whether conditions favour a pollution
          build-up is useful, but only if forecasts are tested fairly against simple alternatives.</>}>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Database, title: "One reference monitor", text: s ? `${s.station.name}: ${num(s.cleaning.valid_hours / 8766, 1)} years of valid hourly readings after quality control.` : "" },
            { icon: CloudSun, title: "Weather that was knowable", text: "Past weather (ERA5) and archived weather forecasts (JMA GSM) issued at least 24 h before each forecast." },
            { icon: Target, title: "Judged against persistence", text: "Every model must beat “pollution stays the same as now”, the simplest sensible forecast." },
          ].map(({ icon: Icon, title, text }) => (
            <Card key={title} className="p-5">
              <Icon className="h-6 w-6 text-leaf" aria-hidden />
              <h3 className="mt-3 font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{text}</p>
            </Card>
          ))}
        </div>
      </Section>

      {/* How it works */}
      <Section kicker="How it works" title="From raw readings to tested forecasts">
        <ol className="grid gap-4 md:grid-cols-4">
          {[
            { icon: Database, t: "Collect", d: "Hourly PM2.5 (OpenAQ) and weather at the station (Open-Meteo)." },
            { icon: Eraser, t: "Clean", d: s ? `Remove ${s.audit.sentinel_minus999.toLocaleString()} “−999” error codes, a stuck sensor and impossible values. No long gaps are filled.` : "Remove error codes and faults." },
            { icon: Brain, t: "Learn", d: "Ridge regression and LightGBM, one model per horizon, from data available at forecast time only." },
            { icon: ShieldCheck, t: "Evaluate", d: "Chronological validation, then a locked hold-out test run exactly once." },
          ].map(({ icon: Icon, t: title, d }, i) => (
            <li key={title}>
              <Card className="h-full p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-leaf-soft text-leaf"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="text-xs font-semibold text-ink-3">Step {i + 1}</span>
                </div>
                <h3 className="mt-3 font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{d}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      {/* Horizons */}
      <Section className="bg-white" kicker="Three forecast horizons" title="How far ahead, and how well"
        intro="Hold-out test, 1 Jul 2024 – 18 Feb 2025 (a monsoon and a severe winter the models never saw). Mean absolute error in µg/m³; lower is better.">
        {m && (
          <div className="grid gap-4 md:grid-cols-3">
            {HORIZONS.map((h) => {
              const p = t(m, h, "persistence"), b = t(m, h, "lgbm_C");
              return (
                <Card key={h} className="p-6">
                  <div className="flex items-baseline justify-between">
                    <p className="font-serif text-3xl font-semibold text-ink">{h} h</p>
                    <Badge tone="leaf">{pct(b.skill_mae)} better</Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-3">{h === 24 ? "Tomorrow, same hour" : h === 48 ? "Two days ahead" : "Three days ahead"}</p>
                  <dl className="mt-5 space-y-3 text-sm">
                    <div className="flex justify-between"><dt className="text-ink-2">LightGBM · C error</dt><dd className="font-semibold tabular text-ink">{num(b.mae)} {UNIT}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-2">Persistence error</dt><dd className="tabular text-ink-2">{num(p.mae)} {UNIT}</dd></div>
                  </dl>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-line-2" aria-hidden>
                    <div className="h-full rounded-full bg-s-lgbm" style={{ width: `${(b.mae / p.mae) * 100}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-ink-3">Bar = model error as a share of persistence error</p>
                </Card>
              );
            })}
          </div>
        )}
      </Section>

      {/* Results */}
      <Section kicker="Research highlights" title="Model performance at a glance">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          {m && <SkillChart m={m} />}
          <div className="space-y-4">
            {m && (() => {
              const b48 = t(m, 48, "lgbm_B"), c48 = t(m, 48, "lgbm_C"), b72 = t(m, 72, "lgbm_B"), c72 = t(m, 72, "lgbm_C");
              const a24 = t(m, 24, "lgbm_A"), bb24 = t(m, 24, "lgbm_B");
              const cov = iv.data?.test.filter((r) => r.season === "all" && r.kind === "cqr") ?? [];
              return <>
                <Callout kind="finding" title="Weather forecasts help at 48–72 hours">
                  Adding archived weather forecasts lowers LightGBM test error from {num(b48.mae)} to {num(c48.mae)} {UNIT} at 48 h
                  and from {num(b72.mae)} to {num(c72.mae)} {UNIT} at 72 h.
                </Callout>
                <Callout kind="info" title="Past weather adds little">
                  Observed weather up to the forecast time does not help consistently: at 24 h, LightGBM error is {num(a24.mae)} without it
                  and {num(bb24.mae)} {UNIT} with it. Recent PM2.5 already carries most of that information.
                </Callout>
                <Callout kind="finding" title="Prediction ranges are calibrated on average">
                  After conformal adjustment, the 80% ranges contain the true value {cov.map((r) => pct(r.coverage, 0)).join(", ")} of the time at
                  24/48/72 h. <Link to="/uncertainty" className="font-medium text-ink underline">See where they fall short</Link>.
                </Callout>
              </>;
            })()}
          </div>
        </div>
      </Section>

      {/* Limitations */}
      <Section className="bg-white" kicker="Honest limits" title="What the system cannot currently do">
        <div className="grid gap-4 md:grid-cols-2">
          <Callout kind="critical" title="Severe smog is substantially under-predicted">
            On test hours above the high-pollution threshold (~{s?.episode_threshold_test[0] ?? "–"} {UNIT}), LightGBM under-predicts by about{" "}
            {epi24 ? num(-epi24.bias, 0) : "–"} {UNIT} on average at 24 h. It is not suitable as a standalone public-health warning system.
          </Callout>
          <Callout kind="warning" title="Historical only, no live forecasts">
            The monitor's last valid reading was on 18 Feb 2025. Forecasts can only be replayed for archived dates.
          </Callout>
          <Callout kind="warning" title="One location">
            All results are for a single monitor in central Lahore and do not generalise to the whole city.
          </Callout>
          <Callout kind="warning" title="Uneven uncertainty by season">
            Interval coverage is close to 80% overall but weaker in winter at 72 h. <Link to="/uncertainty" className="font-medium underline">Details</Link>.
          </Callout>
        </div>
      </Section>

      {/* Methodology + stack */}
      <Section kicker="Methodology" title="Built to be defensible">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Lock, t: "No look-ahead", d: "Automated tests fail if any input uses information from after the forecast time." },
            { icon: Layers, t: "Chronological validation", d: "Four expanding-window folds, each a July–June pollution year, with a 72 h gap." },
            { icon: FlaskConical, t: "Ablation", d: "Three feature sets (A, B, C) isolate the value of past and forecast weather." },
            { icon: Gauge, t: "Uncertainty", d: "Quantile models plus split-conformal calibration for 80% prediction ranges." },
            { icon: CircleCheck, t: "Single test run", d: s ? `Configs frozen, then the hold-out test evaluated once (${s.test_run_utc.slice(0, 10)}) and locked.` : "Configs frozen, then evaluated once." },
            { icon: TriangleAlert, t: "Reported weaknesses", d: "Episode failures, seasonal miscalibration and data gaps are reported, not hidden." },
          ].map(({ icon: Icon, t: title, d }) => (
            <div key={title} className="flex gap-3">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-leaf" aria-hidden />
              <div><p className="font-semibold text-ink">{title}</p><p className="text-sm leading-relaxed text-ink-2">{d}</p></div>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm font-semibold text-ink">Technology</span>
          {["Python", "pandas", "scikit-learn", "LightGBM", "TreeSHAP", "FastAPI", "pytest", "React", "TypeScript", "Tailwind CSS", "Recharts"].map((x) => <Badge key={x}>{x}</Badge>)}
        </div>
        <Link to="/methodology" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-leaf hover:underline">
          Read the full methodology <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Section>
    </>
  );
}

function SkillChart({ m }: { m: Metrics }) {
  const models: ModelKey[] = ["ridge_C", "lgbm_C"];
  const data = HORIZONS.map((h) => ({ h: `${h} h`, ...Object.fromEntries(models.map((k) => [k, +(t(m, h, k).skill_mae * 100).toFixed(1)])) }));
  return (
    <ChartCard title="Improvement over persistence (hold-out test)"
      subtitle="MAE skill = how much lower the error is than “pollution stays the same”. Higher is better."
      legend={models.map((k) => <LegendSwatch key={k} color={MODEL_COLOR[k]} label={MODEL_LABEL[k]} />)}
      footnote="Feature set C = PM2.5 history + calendar + past weather + archived weather forecasts."
      table={<DataTable columns={["Horizon", ...models.map((k) => MODEL_LABEL[k])]} rows={data.map((d) => [d.h, ...models.map((k) => `${d[k as keyof typeof d]}%`)])} />}>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 18, right: 8, left: -12, bottom: 0 }} barGap={2}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="h" {...AXIS} />
            <YAxis {...AXIS} unit="%" domain={[0, 30]} />
            <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v) => `${v}%`} />} />
            {models.map((k) => (
              <Bar key={k} dataKey={k} name={MODEL_LABEL[k]} fill={MODEL_COLOR[k]} radius={[4, 4, 0, 0]} maxBarSize={44}>
                <LabelList dataKey={k} position="top" formatter={(v: unknown) => `${v}%`} style={{ fill: "#3d4a5c", fontSize: 11 }} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
