import { ArrowRight, Brain, Database, Eraser, FlaskConical, Scale, ShieldCheck, CloudSun } from "lucide-react";
import { Badge, Callout, Card, DataTable, Gate, PageHeader, Section } from "../components/ui";
import { useData } from "../lib/data";
import { dayToMs, FSET_LABEL, isoToMs, num, pct, UNIT } from "../lib/format";
import type { Summary } from "../lib/types";

export default function Methodology() {
  const summary = useData("summary");
  return (
    <>
      <PageHeader eyebrow="Research & Methodology" title="How the study was built, and why it can be trusted"
        lead="Every step, from raw sensor files to the single locked test run, is scripted, tested and reproducible with one command. Each design decision and its reason is logged in the repository (reports/decisions.md)." />
      <Gate state={summary}>{(s) => <Body s={s} />}</Gate>
    </>
  );
}

function Body({ s }: { s: Summary }) {
  return (
    <>
      <Section kicker="Pipeline" title="From sensor files to evaluated forecasts">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {[
            [Database, "Download", "OpenAQ archive + Open-Meteo"], [ShieldCheck, "Audit", "codes, gaps, faults"], [Eraser, "Clean", "flag & remove faults"],
            [CloudSun, "Weather", "ERA5 + JMA forecasts"], [FlaskConical, "Features", "lags, calendar, weather"], [Brain, "Models", "baselines, Ridge, LightGBM"],
            [Scale, "Evaluate", "CV, then one test run"],
          ].map(([Icon, t, d], i, arr) => {
            const I = Icon as typeof Database;
            return (
              <li key={String(t)} className="relative">
                <Card className="h-full p-4">
                  <I className="h-5 w-5 text-leaf" aria-hidden />
                  <p className="mt-2 text-sm font-semibold text-ink">{i + 1}. {String(t)}</p>
                  <p className="text-xs leading-snug text-ink-3">{String(d)}</p>
                </Card>
                {i < arr.length - 1 && <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 text-ink-4 lg:block" aria-hidden />}
              </li>
            );
          })}
        </ol>
      </Section>

      <Section className="bg-white" kicker="Data" title="Sources and provenance"
        intro="Only ground-station measurements are used as truth. Model-derived air-quality products (e.g. CAMS reanalysis) are a different kind of data and were excluded.">
        <Card className="overflow-x-auto p-5">
          <DataTable columns={["Source", "What", "Type", "Period", "Access / licence", "Used"]} rows={[
            ["OpenAQ location 8664 (US Diplomatic Post, StateAir)", "Hourly PM2.5, µg/m³", "Reference grade (per OpenAQ)", `${s.span.first.slice(0, 10)} → ${s.span.last_valid.slice(0, 10)}`, "Public S3 archive; attribution to OpenAQ + US Dept of State (licence not stated: unverified)", "Ground truth"],
            ["Open-Meteo Historical Weather (ERA5)", "Temperature, humidity, wind, rain, pressure, cloud", "Reanalysis", "2019–2025", "CC BY 4.0", "Past weather (≤ forecast time)"],
            ["Open-Meteo Previous Runs (JMA GSM)", "Archived forecasts at fixed lead times", "Weather forecast", "2019–2025", "CC BY 4.0", "Forecast weather (issued ≥ 24 h earlier)"],
            ["Zenodo 18673725", "Lahore AQ dataset", "Model-derived (CAMS)", "2022–2026", "Zenodo", "Excluded"],
            ["Low-cost sensor networks (PAQI, PurpleAir…)", "PM2.5", "Low-cost sensors", "varies", "API key / unverified", "Excluded (different sensor type)"],
          ]} />
          <p className="mt-3 text-xs text-ink-3">Only one reference-grade monitor in Lahore appears on OpenAQ. The State Department's own archive site was unreachable during the audit (DNS failure).</p>
        </Card>
      </Section>

      <Section kicker="Data quality" title="Cleaning and quality checks"
        intro="The audit came before any modelling, and its go/no-go rule (≥ ~2 years of data, ~80% completeness in evaluation periods, a full winter in the test set) was passed.">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            ["Missing-value codes", `${s.audit.sentinel_minus999.toLocaleString()} readings of −999 treated as missing (counting them would show ${pct(s.naive_completeness, 0)} completeness instead of ${pct(s.audit.completeness_overall, 0)}).`],
            ["Instrument faults", `${(s.cleaning.invalid.negative ?? 0)} negative readings, ${(s.cleaning.invalid.stuck ?? 0)} h of a stuck sensor and ${(s.cleaning.invalid.low_day ?? 0)} h of implausibly low days were invalidated.`],
            ["Gaps", `${s.cleaning.interpolated_hours} h in gaps of ≤ ${s.design.max_interp_gap_h} h were interpolated for model inputs only. Long gaps (up to ${num(s.audit.longest_gap_h / 24, 0)} days) were never filled.`],
            ["Result", `${pct(s.cleaning.valid_obs_frac, 1)} of hours valid: ${num(s.cleaning.valid_hours / 8766, 1)} years, with ${s.seasons_adequate.winter.length} well-covered winters.`],
          ].map(([t, d]) => <Card key={t} className="p-5"><p className="font-semibold text-ink">{t}</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{d}</p></Card>)}
        </div>
      </Section>

      <Section className="bg-white" kicker="Features" title="Three nested feature sets"
        intro="One model per horizon (24, 48, 72 h). Each predicts the observed PM2.5 at time t + h from what was known at the forecast time t.">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["A", FSET_LABEL.A, ["PM2.5 now and 1–168 h earlier", "Rolling means (6 h – 7 days), 24 h max/min/variability", "Hour of day, day of week, day of year (cyclic)"]],
            ["B", FSET_LABEL.B, ["Everything in A", "ERA5 temperature, humidity, wind (speed & direction), rain, pressure, cloud at t", "Lags of 3, 6 and 24 h; 24–72 h aggregates"]],
            ["C", FSET_LABEL.C, ["Everything in B", "JMA forecasts for the target hour and target day", "Wind, temperature, humidity, rain, pressure, day–night temperature range"]],
          ].map(([k, t, items]) => (
            <Card key={String(k)} className="p-5">
              <Badge tone={k === "C" ? "leaf" : k === "B" ? "sky" : "neutral"}>Set {String(k)}</Badge>
              <p className="mt-3 font-semibold text-ink">{String(t).split(" · ")[1]}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{(items as string[]).map((x) => <li key={x}>{x}</li>)}</ul>
            </Card>
          ))}
        </div>
      </Section>

      <Section kicker="Leakage prevention" title="Only information available at forecast time"
        intro="The most common way forecasting studies overstate their accuracy is by letting the model see the future, for example observed weather on the target day. This study rules that out by construction and by tests.">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card className="p-5 sm:p-6"><LeakageDiagram /></Card>
          <div className="space-y-3">
            <Callout kind="finding" title="Archived forecasts, issued at least 24 h early">
              For horizon h, weather forecasts come from runs predicted 24·(h/24 + 1) hours before their valid time, so every run used was
              initialised at least 24 h before the forecast time, allowing for real publication delay.
            </Callout>
            <Callout kind="info" title="Automated leakage tests">
              Tests perturb all PM2.5 and weather data after a cut-off and check that no earlier input changes. Deliberately injected
              leaks (a 1-hour look-ahead, a too-recent forecast run) make the tests fail.
            </Callout>
            <Callout kind="warning" title="Rejected: Open-Meteo Historical Forecast API">
              It stitches the first few hours of each run, essentially observed weather, so using it for t + h would leak.
            </Callout>
          </div>
        </div>
      </Section>

      <Section className="bg-white" kicker="Validation" title="Chronological splits, never random"
        intro={`Expanding-window cross-validation: each fold trains on all earlier data, leaves a ${s.design.gap_h}-hour gap, and validates on one July–June “pollution year”. The hold-out test came last and was used once.`}>
        <Card className="p-5 sm:p-6"><FoldDiagram s={s} /></Card>
      </Section>

      <Section kicker="Models & selection" title="Simple, well-tested models">
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5"><p className="font-semibold text-ink">Baselines</p><p className="mt-1 text-sm leading-relaxed text-ink-2">Persistence (value now), 24 h mean, weekly seasonal-naive. For these horizons “same hour yesterday” equals persistence.</p></Card>
          <Card className="p-5"><p className="font-semibold text-ink">Ridge regression</p><p className="mt-1 text-sm leading-relaxed text-ink-2">Imputation and scaling fitted on training data only; regularisation strength chosen from 0.1 to 100,000 by CV error.</p></Card>
          <Card className="p-5"><p className="font-semibold text-ink">LightGBM (median loss)</p><p className="mt-1 text-sm leading-relaxed text-ink-2">15 configurations in two documented rounds, chosen by mean CV MAE; neighbouring settings differ by &lt; 0.3 {UNIT}. Quantile versions give the 80% ranges.</p></Card>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Callout kind="finding" title={`Frozen, then tested once (${s.test_run_utc.slice(0, 10)})`}>
            Configurations were hashed and frozen before the hold-out test. The evaluation script refuses to run unless they are frozen, and
            refuses a second run once the lock file exists.
          </Callout>
          <Callout kind="info" title="Ablation">
            The same CV folds, seeds and tuning budget were used for feature sets A, B and C, so differences reflect the inputs, not luck in tuning.
          </Callout>
        </div>
      </Section>

      <Section className="bg-white" kicker="Limitations & future work" title="What this study does not show">
        <div className="grid gap-6 lg:grid-cols-2">
          <ul className="space-y-3">
            {[
              ["Single monitor", "Results are for one point in central Lahore; there is no spatial validation."],
              ["Short, gappy record", "About 4.1 valid years with a 10-month outage in 2022; one test winter and one test monsoon."],
              ["Historical only", `The monitor stopped on ${s.span.last_valid.slice(0, 10)}; no live operation or validation since.`],
              ["Unverified details", "Instrument model, any provider correction, and whether timestamps mark the start or end of the hour (≤ 1 h effect)."],
              ["Missing drivers", "No emissions, crop-fire or boundary-layer-height data; severe episodes are under-predicted."],
            ].map(([t, d]) => <li key={t}><Callout kind="warning" title={t}>{d}</Callout></li>)}
          </ul>
          <Card className="p-6">
            <p className="font-semibold text-ink">Future research opportunities</p>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-2">
              <li>Add fire-activity and emissions information to tackle episode under-prediction.</li>
              <li>Season-wise (Mondrian) conformal calibration to fix winter interval coverage.</li>
              <li>Validate at more reference sites, or carefully corrected low-cost sensors, for spatial generalisation.</li>
              <li>Boundary-layer height from a source available for the whole record.</li>
              <li>Daily-mean targets, which match how air-quality advisories are usually issued.</li>
            </ul>
            <p className="mt-5 font-semibold text-ink">Reproduce</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-ink p-3 text-xs leading-relaxed text-white/90"><code>{`pip install -r requirements.txt
python run.py all      # download → audit → features → models → analysis
python -m pytest -q    # leakage + guard tests`}</code></pre>
          </Card>
        </div>
      </Section>
    </>
  );
}

function LeakageDiagram() {
  // schematic for h = 48: positions are illustrative of order, not to scale
  const X = { run: 70, t: 230, target: 470 };
  return (
    <svg viewBox="0 0 560 230" className="w-full" role="img"
      aria-label="Timeline for a 48-hour forecast: PM2.5 and past weather are used up to the forecast time t; the weather forecast used was initialised at least 24 hours before t; the target is PM2.5 at t plus 48 hours.">
      <g fontFamily="Inter, sans-serif" fontSize="12">
        <line x1="20" x2="540" y1="150" y2="150" stroke="#98a1ad" strokeWidth="2" markerEnd="url(#arr)" />
        <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#98a1ad" /></marker></defs>
        <rect x="20" y="96" width={X.t - 20} height="26" rx="6" fill="#cde2fb" />
        <text x="30" y="113" fill="#0f1b2d">PM2.5 + past weather (ERA5)</text>
        <rect x={X.run} y="56" width={X.target - X.run} height="26" rx="6" fill="#d3ebe1" />
        <text x={X.t + 12} y="73" fill="#0f1b2d">JMA forecast run (valid up to t + h)</text>
        {[[X.run, "run initialised", "≤ t − 24 h"], [X.t, "forecast time", "t"], [X.target, "target", "t + 48 h"]].map(([x, a, b]) => (
          <g key={String(a)}>
            <line x1={Number(x)} x2={Number(x)} y1="40" y2="160" stroke={x === X.t ? "#0f1b2d" : "#98a1ad"} strokeDasharray={x === X.t ? undefined : "4 3"} strokeWidth={x === X.t ? 2 : 1} />
            <text x={Number(x)} y="182" textAnchor="middle" fill="#3d4a5c">{String(a)}</text>
            <text x={Number(x)} y="200" textAnchor="middle" fill="#0f1b2d" fontWeight="600">{String(b)}</text>
          </g>
        ))}
        <circle cx={X.target} cy="150" r="7" fill="#fff" stroke="#0f1b2d" strokeWidth="3" />
        <rect x={X.t + 2} y="96" width={X.target - X.t - 4} height="26" rx="6" fill="#fbeaea" />
        <text x={(X.t + X.target) / 2} y="113" textAnchor="middle" fill="#b42f2f">observed data here is never used</text>
        <text x="20" y="26" fill="#66707f">Example: a 48-hour forecast (not to scale)</text>
      </g>
    </svg>
  );
}

function FoldDiagram({ s }: { s: Summary }) {
  const start = isoToMs(s.span.first), end = isoToMs(s.span.last_valid);
  const W = 860, L = 120, R = 20, x = (ms: number) => L + ((ms - start) / (end - start)) * (W - L - R);
  const vs = s.design.cv_val_starts.map(dayToMs), test = dayToMs(s.design.test_start);
  const ends = [...vs.slice(1), test];
  const years = [2020, 2021, 2022, 2023, 2024, 2025];
  const rows = [...vs.map((v, i) => ({ label: `Fold ${i + 1}`, train: [start, v - s.design.gap_h * 3600000], val: [v, ends[i]] as number[], test: null as number[] | null })),
    { label: "Final test", train: [start, test - s.design.gap_h * 3600000], val: null as number[] | null, test: [test, end] }];
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${rows.length * 34 + 62}`} className="min-w-[640px]" role="img"
        aria-label="Four cross-validation folds with expanding training windows and one-year validation blocks, followed by the final hold-out test from 1 July 2024.">
        <g fontFamily="Inter, sans-serif" fontSize="12">
          {years.map((y) => { const ms = dayToMs(`${y}-01-01`); return ms > start && ms < end ? <g key={y}><line x1={x(ms)} x2={x(ms)} y1="0" y2={rows.length * 34} stroke="#eef0ec" /><text x={x(ms)} y={rows.length * 34 + 18} textAnchor="middle" fill="#66707f">{y}</text></g> : null; })}
          {rows.map((r, i) => (
            <g key={r.label} transform={`translate(0 ${i * 34 + 6})`}>
              <text x="0" y="16" fill="#0f1b2d" fontWeight="600">{r.label}</text>
              <rect x={x(r.train[0])} y="2" width={x(r.train[1]) - x(r.train[0])} height="20" rx="4" fill="#86b6ef" />
              {r.val && <rect x={x(r.val[0])} y="2" width={x(r.val[1]) - x(r.val[0])} height="20" rx="4" fill="#1baf7a" />}
              {r.test && <rect x={x(r.test[0])} y="2" width={x(r.test[1]) - x(r.test[0])} height="20" rx="4" fill="#eda100" />}
            </g>
          ))}
          <g transform={`translate(${L} ${rows.length * 34 + 50})`}>
            {[["#86b6ef", "train"], ["#1baf7a", "validate"], ["#eda100", "hold-out test (once)"]].map(([c, l], i) => (
              <g key={l} transform={`translate(${i * 150} 0)`}><rect width="14" height="10" rx="2" fill={c} y="-9" /><text x="20" fill="#3d4a5c">{l}</text></g>
            ))}
          </g>
        </g>
      </svg>
      <p className="mt-2 text-xs text-ink-3">The 2022 outage makes fold 3's validation year sparse. A {s.design.gap_h} h gap separates training from validation in every fold (too small to see at this scale).</p>
    </div>
  );
}
