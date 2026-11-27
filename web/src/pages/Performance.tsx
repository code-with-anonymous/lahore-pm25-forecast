import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ErrorBar, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Callout, Card, ChartCard, DataTable, Gate, LegendItem, LegendSwatch, PageHeader, Section, Segmented } from "../components/ui";
import { AXIS, ChartTip, GRID } from "../components/chart";
import { useData } from "../lib/data";
import { FSET_LABEL, MODEL_COLOR, MODEL_LABEL, num, pct, SEASON_ORDER, SEASON_SHORT, signed, UNIT } from "../lib/format";
import { HORIZONS, type Metrics, type ModelKey } from "../lib/types";

type Mode = "Hold-out test" | "Cross-validation";
const MODELS: ModelKey[] = ["persistence", "ridge_A", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"];
const ABLATION: ModelKey[] = ["ridge_A", "ridge_B", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"];

/** Unified accessor: test rows have single values; CV rows have mean ± sd over 4 folds. */
function row(m: Metrics, mode: Mode, h: number, model: ModelKey) {
  if (mode === "Hold-out test") {
    const r = m.test.find((x) => x.horizon === h && x.model === model)!;
    return { mae: r.mae, rmse: r.rmse, bias: r.bias, skill: r.skill_mae, r2: r.r2, mae_sd: 0, rmse_sd: 0, skill_sd: 0, n: r.n };
  }
  const r = m.cv_summary.find((x) => x.horizon === h && x.model === model)!;
  return { mae: r.mae_mean, rmse: r.rmse_mean, bias: r.bias_mean, skill: r.skill_mae_mean, r2: r.r2_mean, mae_sd: r.mae_sd, rmse_sd: r.rmse_sd, skill_sd: r.skill_mae_sd, n: r.n_total };
}

export default function Performance() {
  const metrics = useData("metrics");
  const [mode, setMode] = useState<Mode>("Hold-out test");
  return (
    <>
      <PageHeader eyebrow="Model Performance" title="Do the models beat the simple alternative?"
        lead="Every model is compared with persistence, the forecast that “pollution stays the same as now”. Results are shown for the four-fold chronological cross-validation and for the hold-out test, which was evaluated exactly once after all choices were frozen.">
        <div className="mt-6"><Segmented label="Evaluation" options={["Hold-out test", "Cross-validation"] as const} value={mode} onChange={setMode} /></div>
      </PageHeader>
      <Gate state={metrics}>{(m) => <Body m={m} mode={mode} />}</Gate>
    </>
  );
}

function Body({ m, mode }: { m: Metrics; mode: Mode }) {
  const t = (h: number, k: ModelKey) => row(m, "Hold-out test", h, k);
  const cvNote = mode === "Cross-validation" ? "Mean over 4 folds; error bars and ± show the spread (1 sd) across folds." : "Single run on 1 Jul 2024 – 18 Feb 2025; about 5,400 forecasts per horizon.";
  return (
    <>
      <Section>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { t: "MAE (mean absolute error)", d: "The typical size of a forecast miss, in µg/m³. Lower is better. The main metric here." },
            { t: "RMSE", d: "Like MAE, but large misses count much more. Sensitive to smog episodes." },
            { t: "Bias", d: "Average of forecast − observed. Negative means forecasts are too low on average." },
            { t: "Skill vs persistence", d: "How much lower the MAE is than persistence's: 20% means one-fifth smaller errors. 0% means no better." },
          ].map((x) => (
            <Card key={x.t} className="p-4">
              <p className="text-sm font-semibold text-ink">{x.t}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{x.d}</p>
            </Card>
          ))}
        </div>
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Callout kind="finding" title="Main finding: archived weather forecasts help at 48–72 hours">
            On the hold-out test, adding archived weather forecasts (feature set B → C) lowers LightGBM's MAE from {num(t(48, "lgbm_B").mae)} to{" "}
            {num(t(48, "lgbm_C").mae)} {UNIT} at 48 h and from {num(t(72, "lgbm_B").mae)} to {num(t(72, "lgbm_C").mae)} {UNIT} at 72 h.
            Cross-validation agrees (skill {pct(row(m, "Cross-validation", 72, "lgbm_B").skill, 1)} → {pct(row(m, "Cross-validation", 72, "lgbm_C").skill, 1)} at 72 h).
          </Callout>
          <Callout kind="info" title="Past weather adds little, and not consistently">
            Adding weather observed up to the forecast time (A → B) helps slightly in cross-validation but not on the test set: LightGBM's
            24 h test MAE goes from {num(t(24, "lgbm_A").mae)} to {num(t(24, "lgbm_B").mae)} {UNIT}. At 24 h, Ridge · C and LightGBM · C tie
            ({pct(t(24, "ridge_C").skill)} vs {pct(t(24, "lgbm_C").skill)} skill).
          </Callout>
        </div>
      </Section>

      <Section className="bg-white" kicker={mode} title="Errors by model and horizon" intro={cvNote}>
        <div className="grid gap-6 lg:grid-cols-2">
          <MetricBars m={m} mode={mode} metric="mae" title="Mean absolute error (MAE)" />
          <MetricBars m={m} mode={mode} metric="rmse" title="Root mean squared error (RMSE)" />
        </div>
        <p className="mt-4 text-sm text-ink-3">
          Ridge has lower RMSE than LightGBM because LightGBM is trained to predict the median: it is less affected by typical errors but
          under-shoots peaks more (test bias about {num(t(24, "lgbm_C").bias, 0)} to {num(t(72, "lgbm_C").bias, 0)} {UNIT}), which RMSE penalises.
        </p>
      </Section>

      <Section kicker="Ablation" title="What does each type of input add?"
        intro={<>Three feature sets isolate the value of weather: <strong>{FSET_LABEL.A}</strong>; <strong>{FSET_LABEL.B}</strong>; <strong>{FSET_LABEL.C}</strong>.</>}>
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <SkillLines m={m} mode={mode} />
          <CvVsTest m={m} />
        </div>
      </Section>

      <Section className="bg-white" kicker="Where it works" title="Performance by season and in high-pollution episodes">
        <div className="grid gap-6 lg:grid-cols-2">
          <SeasonTable m={m} mode={mode} />
          <EpisodeTable m={m} mode={mode} />
        </div>
      </Section>

      <Section kicker="All results" title={`Complete ${mode === "Hold-out test" ? "hold-out test" : "cross-validation"} table`}>
        <Card className="overflow-x-auto p-5">
          <DataTable columns={["Model", "Horizon", "MAE", "RMSE", "Bias", "Skill vs persistence", "R² (secondary)"]}
            rows={HORIZONS.flatMap((h) => (["persistence", "mean24", "snaive_weekly", ...ABLATION] as ModelKey[]).map((k) => {
              const r = row(m, mode, h, k);
              const sd = (v: number, s: number, d = 1) => (mode === "Cross-validation" ? `${num(v, d)} ± ${num(s, d)}` : num(v, d));
              return [MODEL_LABEL[k], `${h} h`, sd(r.mae, r.mae_sd), sd(r.rmse, r.rmse_sd), signed(r.bias), mode === "Cross-validation" ? `${pct(r.skill)} ± ${pct(r.skill_sd)}` : pct(r.skill), num(r.r2, 2)];
            }))} />
          <p className="mt-3 text-xs text-ink-3">Units: µg/m³. “24 h mean” and “weekly seasonal-naive” are extra baselines; for these horizons “same hour yesterday” equals persistence.</p>
        </Card>
      </Section>
    </>
  );
}

function MetricBars({ m, mode, metric, title }: { m: Metrics; mode: Mode; metric: "mae" | "rmse"; title: string }) {
  const data = HORIZONS.map((h) => Object.fromEntries([["h", `${h} h`], ...MODELS.flatMap((k) => {
    const r = row(m, mode, h, k);
    return [[k, +r[metric].toFixed(1)], [`${k}_sd`, +(metric === "mae" ? r.mae_sd : r.rmse_sd).toFixed(1)]];
  })]));
  return (
    <ChartCard title={title} subtitle="µg/m³, lower is better"
      legend={MODELS.map((k) => <LegendSwatch key={k} color={MODEL_COLOR[k]} label={MODEL_LABEL[k]} />)}
      table={<DataTable columns={["Horizon", ...MODELS.map((k) => MODEL_LABEL[k])]} rows={data.map((d) => [d.h as string, ...MODELS.map((k) => num(d[k] as number))])} />}>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -10, bottom: 0 }} barGap={2} barCategoryGap="18%">
            <CartesianGrid {...GRID} />
            <XAxis dataKey="h" {...AXIS} />
            <YAxis {...AXIS} width={44} />
            <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v, it) => mode === "Cross-validation" ? `${num(Number(v))} ± ${num(Number(it.payload?.[`${String(it.dataKey)}_sd`]))}` : num(Number(v))} />} />
            {MODELS.map((k) => (
              <Bar key={k} dataKey={k} name={MODEL_LABEL[k]} fill={MODEL_COLOR[k]} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                {mode === "Cross-validation" && <ErrorBar dataKey={`${k}_sd`} width={3} stroke="#3d4a5c" strokeWidth={1} />}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function SkillLines({ m, mode }: { m: Metrics; mode: Mode }) {
  const data = HORIZONS.map((h) => Object.fromEntries([["h", h], ...ABLATION.flatMap((k) => {
    const r = row(m, mode, h, k);
    return [[k, +(r.skill * 100).toFixed(1)], [`${k}_sd`, +(r.skill_sd * 100).toFixed(1)]];
  })]));
  return (
    <ChartCard title={`Skill vs persistence by feature set (${mode.toLowerCase()})`}
      subtitle="Higher is better. Solid: LightGBM; dashed: Ridge. Darker shade = more inputs (A → B → C)."
      legend={ABLATION.map((k) => <LegendItem key={k} color={MODEL_COLOR[k]} label={MODEL_LABEL[k]} dashed={k.startsWith("ridge")} />)}
      table={<DataTable columns={["Horizon", ...ABLATION.map((k) => MODEL_LABEL[k])]} rows={data.map((d) => [`${d.h} h`, ...ABLATION.map((k) => `${d[k]}%`)])} />}>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="h" type="number" domain={[18, 78]} ticks={[24, 48, 72]} tickFormatter={(v: number) => `${v} h`} {...AXIS} />
            <YAxis {...AXIS} unit="%" width={46} domain={[0, 35]} ticks={[0, 10, 20, 30]} />
            <ReferenceLine y={0} stroke="#98a1ad" />
            <Tooltip content={<ChartTip labelFormat={(l) => `${l} h ahead`} valueFormat={(v) => `${v}%`} />} />
            {ABLATION.map((k) => (
              <Line key={k} dataKey={k} name={MODEL_LABEL[k]} stroke={MODEL_COLOR[k]} strokeWidth={2} strokeDasharray={k.startsWith("ridge") ? "6 4" : undefined}
                dot={{ r: 4, strokeWidth: 2, fill: "#fff" }} isAnimationActive={false}>
                {mode === "Cross-validation" && <ErrorBar dataKey={`${k}_sd`} width={4} stroke={MODEL_COLOR[k]} strokeWidth={1} />}
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

function CvVsTest({ m }: { m: Metrics }) {
  const keys: ModelKey[] = ["ridge_C", "lgbm_C"];
  const rows = HORIZONS.flatMap((h) => keys.map((k) => ({ h, k, cv: row(m, "Cross-validation", h, k), test: row(m, "Hold-out test", h, k) })));
  const max = 0.36;
  return (
    <Card className="p-5 sm:p-6">
      <h3 className="text-base font-semibold text-ink">Cross-validation vs hold-out test</h3>
      <p className="mt-1 text-sm text-ink-3">Skill vs persistence. Bar: CV mean ± 1 sd over 4 folds; diamond: the single test result.</p>
      <ul className="mt-5 space-y-4">
        {rows.map(({ h, k, cv, test }) => {
          const p = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
          return (
            <li key={`${h}${k}`}>
              <div className="flex justify-between text-sm"><span className="text-ink-2">{h} h · {MODEL_LABEL[k]}</span>
                <span className="tabular text-ink">CV {pct(cv.skill)} · test <strong>{pct(test.skill)}</strong></span></div>
              <div className="relative mt-1.5 h-4" aria-hidden>
                <div className="absolute inset-x-0 top-1.5 h-1 rounded bg-line-2" />
                <div className="absolute top-1 h-2 rounded" style={{ left: p(cv.skill - cv.skill_sd), width: `calc(${p(cv.skill + cv.skill_sd)} - ${p(cv.skill - cv.skill_sd)})`, background: MODEL_COLOR[k], opacity: 0.35 }} />
                <div className="absolute top-0.5 h-3 w-[3px] -translate-x-1/2 rounded" style={{ left: p(cv.skill), background: MODEL_COLOR[k] }} />
                <div className="absolute top-0.5 h-3 w-3 -translate-x-1/2 rotate-45 border-2 border-ink bg-white" style={{ left: p(test.skill) }} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex justify-between text-[11px] text-ink-3 tabular"><span>0%</span><span>12%</span><span>24%</span><span>36%</span></div>
      <p className="mt-4 text-sm text-ink-2">Test results fall within or near the CV spread: the improvement is not an artefact of one lucky split. CV scores of tuned models are slightly optimistic because settings were chosen on those folds.</p>
    </Card>
  );
}

function SeasonTable({ m, mode }: { m: Metrics; mode: Mode }) {
  const src = mode === "Hold-out test" ? m.test_by_season : m.cv_by_season;
  const keys: ModelKey[] = ["ridge_C", "lgbm_A", "lgbm_C"];
  const seasons = SEASON_ORDER.filter((s) => src.some((r) => r.season === s));
  return (
    <ChartCard title="Skill vs persistence by season" subtitle={mode === "Hold-out test" ? "Hold-out test (no pre-monsoon months in the test window)." : "Cross-validation, pooled over folds."}>
      <DataTable columns={["Season", "Horizon", "Persistence MAE", ...keys.map((k) => MODEL_LABEL[k])]}
        rows={seasons.flatMap((s) => HORIZONS.map((h) => {
          const g = (k: ModelKey) => src.find((r) => r.season === s && r.horizon === h && r.model === k);
          return [SEASON_SHORT[s], `${h} h`, num(g("persistence")?.mae, 0), ...keys.map((k) => pct(g(k)?.skill_mae, 0))];
        }))} />
      <p className="mt-3 text-sm text-ink-2">Errors are 3–4× larger in winter than in the monsoon, but relative skill is similar: the difficulty comes from the size and volatility of winter pollution.</p>
    </ChartCard>
  );
}

function EpisodeTable({ m, mode }: { m: Metrics; mode: Mode }) {
  const src = mode === "Hold-out test" ? m.test_episodes : m.cv_episodes;
  const keys: ModelKey[] = ["persistence", "ridge_C", "lgbm_C"];
  const thr = mode === "Hold-out test" ? `≈ ${m.test_episodes.find((r) => r.episode_threshold)?.episode_threshold?.toFixed(0)} µg/m³` : "254–281 µg/m³ (per fold)";
  return (
    <ChartCard title="High-pollution episodes vs other hours" subtitle={`Episode = target at or above the 90th percentile of training data (${thr}).`}>
      <DataTable columns={["Hours", "Horizon", ...keys.map((k) => `${MODEL_LABEL[k]} MAE / bias`)]}
        rows={(["episode", "non_episode"] as const).flatMap((e) => HORIZONS.map((h) => {
          const g = (k: ModelKey) => src.find((r) => r.episode === e && r.horizon === h && r.model === k);
          return [e === "episode" ? "Episode" : "Other", `${h} h`, ...keys.map((k) => `${num(g(k)?.mae, 0)} / ${signed(g(k)?.bias ?? 0, 0)}`)];
        }))} />
      <Callout kind="critical" className="mt-4" title="Not suitable as a standalone health-warning system">
        During episodes LightGBM is no better than persistence, Ridge only slightly better, and both under-predict by well over
        100 µg/m³ on average. Outside episodes both are clearly better than persistence.
      </Callout>
    </ChartCard>
  );
}
