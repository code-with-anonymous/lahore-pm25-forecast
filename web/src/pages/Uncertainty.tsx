import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ErrorBar, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Callout, Card, ChartCard, DataTable, Gate, LegendItem, LegendSwatch, PageHeader, Section, Segmented } from "../components/ui";
import { AXIS, ChartTip, GRID } from "../components/chart";
import { useData } from "../lib/data";
import { num, pct, SEASON_COLOR, SEASON_ORDER, SEASON_SHORT, UNIT } from "../lib/format";
import { HORIZONS, type Intervals, type Season } from "../lib/types";

const RAW = "#9ec5f4", CQR = "#1c5cab";

export default function Uncertainty() {
  const iv = useData("intervals");
  return (
    <>
      <PageHeader eyebrow="Prediction Uncertainty" title="How sure is each forecast?"
        lead="Alongside each forecast, the system gives an 80% range: an interval that should contain the true PM2.5 value in about 8 of every 10 forecasts. This page checks whether it does." />
      <Gate state={iv}>{(d) => <Body d={d} />}</Gate>
    </>
  );
}

function Body({ d }: { d: Intervals }) {
  const [mode, setMode] = useState<"Hold-out test" | "Cross-validation">("Hold-out test");
  const tAll = (h: number, k: "raw" | "cqr") => d.test.find((r) => r.horizon === h && r.kind === k && r.season === "all")!;
  const w72 = d.test.find((r) => r.horizon === 72 && r.kind === "cqr" && r.season === "winter")!;
  const m72 = d.test.find((r) => r.horizon === 72 && r.kind === "cqr" && r.season === "monsoon")!;
  const cov = HORIZONS.map((h) => {
    if (mode === "Hold-out test") return { h: `${h} h`, raw: +(tAll(h, "raw").coverage * 100).toFixed(1), cqr: +(tAll(h, "cqr").coverage * 100).toFixed(1), raw_sd: 0, cqr_sd: 0 };
    const r = d.cv.find((x) => x.horizon === h && x.kind === "raw")!, c = d.cv.find((x) => x.horizon === h && x.kind === "cqr")!;
    return { h: `${h} h`, raw: +(r.coverage_mean * 100).toFixed(1), cqr: +(c.coverage_mean * 100).toFixed(1), raw_sd: +(r.coverage_std * 100).toFixed(1), cqr_sd: +(c.coverage_std * 100).toFixed(1) };
  });
  const seasons = SEASON_ORDER.filter((s) => d.test.some((r) => r.season === s));
  const bySeason = seasons.map((s) => Object.fromEntries([["season", SEASON_SHORT[s]], ...HORIZONS.map((h) => [`h${h}`, +(d.test.find((r) => r.horizon === h && r.kind === "cqr" && r.season === s)!.coverage * 100).toFixed(1)])]));
  const above = HORIZONS.map((h) => tAll(h, "cqr"));

  return (
    <>
      <Section>
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <Card className="p-6">
            <h2 className="font-serif text-2xl font-semibold text-ink">Reading an 80% range</h2>
            <IntervalAnatomy />
            <ol className="mt-5 space-y-2 text-sm leading-relaxed text-ink-2">
              <li><strong className="text-ink">Median prediction:</strong> the central forecast (a LightGBM model trained for the 50th percentile).</li>
              <li><strong className="text-ink">Lower and upper bounds:</strong> two more models trained for the 10th and 90th percentiles.</li>
              <li><strong className="text-ink">Conformal widening:</strong> the bounds are pushed out by a margin learned from the previous year's misses
                (test margins: {HORIZONS.map((h) => `${num(d.conformal_offset[`h${h}`], 1)}`).join(" / ")} {UNIT} at 24/48/72 h).</li>
              <li><strong className="text-ink">Nominal 80% coverage:</strong> if it is calibrated, the truth lands inside about 80% of the time. Wider ranges mean more uncertainty.</li>
            </ol>
          </Card>
          <div className="space-y-4">
            <Callout kind="finding" title="Calibrated on average after adjustment">
              Raw quantile ranges were too narrow: on the hold-out test they covered {HORIZONS.map((h) => pct(tAll(h, "raw").coverage, 0)).join(", ")} at 24/48/72 h.
              After split-conformal adjustment: {HORIZONS.map((h) => pct(tAll(h, "cqr").coverage, 0)).join(", ")}, close to the 80% target.
            </Callout>
            <Callout kind="critical" title={`Winter 72 h coverage is weaker: ${pct(w72.coverage, 0)}`}>
              Coverage is only guaranteed on average. In winter at 72 h the adjusted range contains the truth {pct(w72.coverage, 0)} of the time,
              versus {pct(m72.coverage, 0)} in the monsoon, despite winter ranges being far wider ({num(w72.width, 0)} vs {num(m72.width, 0)} {UNIT}).
            </Callout>
            <Callout kind="info" title="When the range misses, the truth is usually above it">
              Share of test hours above the upper bound: {above.map((r) => pct(r.above, 0)).join(" / ")}; below the lower bound:{" "}
              {above.map((r) => pct(r.below, 0)).join(" / ")} (24/48/72 h). Misses are mostly smog the model did not see coming.
            </Callout>
          </div>
        </div>
      </Section>

      <Section className="bg-white" kicker="Coverage" title="Raw vs conformal-adjusted coverage"
        intro={mode === "Hold-out test" ? "Single hold-out run, 1 Jul 2024 – 18 Feb 2025." : "Cross-validation folds 2–4 (fold 1 has no previous year to calibrate on); mean ± 1 sd."}>
        <div className="grid gap-6 lg:grid-cols-2">
          <ChartCard title="Share of forecasts whose 80% range contained the truth"
            actions={<Segmented label="Evaluation" options={["Hold-out test", "Cross-validation"] as const} value={mode} onChange={setMode} />}
            legend={<><LegendSwatch color={RAW} label="Raw quantile range" /><LegendSwatch color={CQR} label="Conformal-adjusted" /><LegendItem color="#b42f2f" label="80% target" dashed /></>}
            table={<DataTable columns={["Horizon", "Raw", "Adjusted"]} rows={cov.map((c) => [c.h, `${c.raw}%`, `${c.cqr}%`])} />}>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cov} margin={{ top: 20, right: 8, left: -12, bottom: 0 }} barGap={2}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="h" {...AXIS} />
                  <YAxis {...AXIS} unit="%" domain={[50, 100]} ticks={[50, 60, 70, 80, 90, 100]} />
                  <ReferenceLine y={80} stroke="#b42f2f" strokeDasharray="5 4" />
                  <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v) => `${v}%`} />} />
                  <Bar dataKey="raw" name="Raw" fill={RAW} radius={[4, 4, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                    {mode === "Cross-validation" && <ErrorBar dataKey="raw_sd" width={4} stroke="#3d4a5c" />}
                    <LabelList dataKey="raw" position="top" formatter={(v: unknown) => `${Math.round(Number(v))}%`} style={{ fill: "#3d4a5c", fontSize: 11 }} />
                  </Bar>
                  <Bar dataKey="cqr" name="Adjusted" fill={CQR} radius={[4, 4, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                    {mode === "Cross-validation" && <ErrorBar dataKey="cqr_sd" width={4} stroke="#3d4a5c" />}
                    <LabelList dataKey="cqr" position="top" formatter={(v: unknown) => `${Math.round(Number(v))}%`} style={{ fill: "#3d4a5c", fontSize: 11 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <ChartCard title="Adjusted coverage by season (hold-out test)"
            subtitle="The same calibration, split by the season of the target time. The test window has no pre-monsoon months."
            legend={HORIZONS.map((h, i) => <LegendSwatch key={h} color={["#86b6ef", "#3987e5", "#184f95"][i]} label={`${h} h`} />)}
            table={<DataTable columns={["Season", ...HORIZONS.map((h) => `${h} h`)]} rows={bySeason.map((r) => [r.season as string, ...HORIZONS.map((h) => `${r[`h${h}`]}%`)])} />}>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bySeason} margin={{ top: 20, right: 8, left: -12, bottom: 0 }} barGap={2}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="season" {...AXIS} />
                  <YAxis {...AXIS} unit="%" domain={[50, 100]} ticks={[50, 60, 70, 80, 90, 100]} />
                  <ReferenceLine y={80} stroke="#b42f2f" strokeDasharray="5 4" />
                  <Tooltip cursor={{ fill: "#f1f3ef" }} content={<ChartTip valueFormat={(v) => `${v}%`} />} />
                  {HORIZONS.map((h, i) => (
                    <Bar key={h} dataKey={`h${h}`} name={`${h} h`} fill={["#86b6ef", "#3987e5", "#184f95"][i]} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false}>
                      <LabelList dataKey={`h${h}`} position="top" formatter={(v: unknown) => `${Math.round(Number(v))}`} style={{ fill: "#3d4a5c", fontSize: 10 }} />
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      </Section>

      <Section kicker="Width" title="How wide are the ranges?"
        intro="A range is only useful if it is reasonably narrow. The quantile models adapt the width to conditions: narrow in the clean monsoon, very wide in winter.">
        <Card className="overflow-x-auto p-5">
          <DataTable columns={["Season", ...HORIZONS.flatMap((h) => [`${h} h width`, `${h} h coverage`])]}
            rows={(["all", ...seasons] as (Season | "all")[]).map((s) => [s === "all" ? "All test hours" : SEASON_SHORT[s],
              ...HORIZONS.flatMap((h) => { const r = d.test.find((x) => x.horizon === h && x.kind === "cqr" && x.season === s)!; return [`${num(r.width, 0)} ${UNIT}`, pct(r.coverage, 0)]; })])} />
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
            {seasons.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SEASON_COLOR[s] }} />{SEASON_SHORT[s]}</span>)}
          </div>
        </Card>
        <Callout kind="info" className="mt-6" title="Why a single adjustment cannot fix every season">
          Split-conformal calibration widens all ranges by one margin, which guarantees average coverage but not coverage within each
          season. Calibrating separately per season (Mondrian conformal) is the natural next step; it was not attempted in this study.
        </Callout>
      </Section>
    </>
  );
}

function IntervalAnatomy() {
  return (
    <svg viewBox="0 0 520 150" className="mt-4 w-full" role="img" aria-label="Diagram: a horizontal range from the lower bound to the upper bound, with the median prediction inside and conformal widening at both ends.">
      <line x1="20" x2="500" y1="78" y2="78" stroke="#e3e6e1" strokeWidth="2" />
      <rect x="92" y="62" width="336" height="32" rx="8" fill="#e6f0fb" stroke="#9ec5f4" strokeDasharray="4 3" />
      <rect x="130" y="62" width="260" height="32" rx="8" fill="#9ec5f4" />
      <rect x="226" y="54" width="4" height="48" rx="2" fill="#1c5cab" />
      <g fontSize="12" fill="#3d4a5c" fontFamily="Inter, sans-serif">
        <text x="130" y="122" textAnchor="middle">10th pct</text>
        <text x="390" y="122" textAnchor="middle">90th pct</text>
        <text x="228" y="40" textAnchor="middle" fill="#0f1b2d" fontWeight="600">median forecast</text>
        <text x="92" y="140" textAnchor="middle" fill="#66707f">lower bound</text>
        <text x="428" y="140" textAnchor="middle" fill="#66707f">upper bound</text>
        <text x="111" y="56" textAnchor="middle" fill="#66707f" fontSize="11">+ margin</text>
        <text x="409" y="56" textAnchor="middle" fill="#66707f" fontSize="11">+ margin</text>
      </g>
      <text x="260" y="18" textAnchor="middle" fontSize="12" fill="#66707f" fontFamily="Inter, sans-serif">PM2.5 (µg/m³) →</text>
    </svg>
  );
}
