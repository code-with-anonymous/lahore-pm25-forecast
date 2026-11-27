import { useState } from "react";
import { Callout, Card, ChartCard, DataTable, Gate, LegendSwatch, PageHeader, Section, Segmented, StatTile } from "../components/ui";
import { useData } from "../lib/data";
import { featureLabel, GROUP_COLOR, GROUP_ORDER, num, pct, UNIT } from "../lib/format";
import { HORIZONS, type Horizon, type Shap } from "../lib/types";

export default function Explainability() {
  const shap = useData("shap");
  const [h, setH] = useState<Horizon>(72);
  return (
    <>
      <PageHeader eyebrow="Model Explainability" title="What the model pays attention to"
        lead="TreeSHAP splits each LightGBM · C prediction into contributions from its inputs. Averaging their size shows which inputs the model relies on. It was computed on the cross-validation folds only; the locked test set was not used.">
        <div className="mt-6 max-w-3xl">
          <Callout kind="warning" title="Associations, not causes">
            SHAP describes how this model uses its inputs, not what causes pollution. Correlated inputs (for example past temperature and
            the time of year) share credit, so a large SHAP value does not prove an input is needed.
          </Callout>
        </div>
      </PageHeader>
      <Gate state={shap}>{(s) => <Body s={s} h={h} setH={setH} />}</Gate>
    </>
  );
}

function Body({ s, h, setH }: { s: Shap; h: Horizon; setH: (h: Horizon) => void }) {
  const top = s.features.filter((f) => f.horizon === h).sort((a, b) => b.shap_mean - a.shap_mean).slice(0, 15)
    .map((f) => ({ ...f, label: featureLabel(f.feature), sd: f.shap_sd }));
  const ff = s.stability.filter((x) => x.pair === "fold_vs_fold");
  const sp = s.stability.filter((x) => x.pair === "shap_vs_perm");
  const topWeather = s.features.filter((f) => f.horizon === h && f.group === "forecast weather").sort((a, b) => b.shap_mean - a.shap_mean)[0];
  return (
    <>
      <Section>
        <ChartCard title={`Top 15 inputs by mean |SHAP|, ${h} h ahead`}
          subtitle={<>Average size of each input's contribution to a prediction, in {UNIT}. Error bars: spread (1 sd) across the 4 CV folds.</>}
          actions={<Segmented label="Forecast horizon" options={HORIZONS} value={h} onChange={setH} format={(v) => `${v} h`} />}
          legend={GROUP_ORDER.map((g) => <LegendSwatch key={g} color={GROUP_COLOR[g]} label={g} />)}
          table={<DataTable columns={["Input", "Group", `Mean |SHAP| (${UNIT})`, "sd across folds", "Permutation importance (MAE increase)"]}
            rows={top.map((f) => [f.label, f.group, num(f.shap_mean, 2), num(f.sd, 2), num(f.perm_mean, 2)])} />}
          footnote={<>Feature names are model inputs, e.g. “Forecast wind speed, target-day mean” is the JMA forecast issued ≥ 24 h before the forecast time.</>}>
          <ShapBars rows={top} />
        </ChartCard>
      </Section>

      <Section className="bg-white" kicker="Feature groups" title="How credit is shared between types of input"
        intro="Share of total mean |SHAP| by input group, averaged over folds. Further ahead, recent PM2.5 matters less and the season and weather forecasts matter more.">
        <Card className="p-5 sm:p-6">
          <div className="space-y-5">
            {HORIZONS.map((hh) => {
              const g = GROUP_ORDER.map((name) => s.groups.find((x) => x.horizon === hh && x.group === name)!);
              return (
                <div key={hh}>
                  <p className="mb-1.5 text-sm font-medium text-ink">{hh} h ahead</p>
                  <div className="flex h-9 overflow-hidden rounded-lg" role="img"
                    aria-label={`${hh} h: ${g.map((x) => `${x.group} ${pct(x.mean, 0)}`).join(", ")}`}>
                    {g.map((x) => (
                      <div key={x.group} className="flex items-center justify-center border-r-2 border-white text-xs font-semibold text-white last:border-0"
                        style={{ width: `${x.mean * 100}%`, background: GROUP_COLOR[x.group] }} title={`${x.group}: ${pct(x.mean, 0)} ± ${pct(x.std, 0)}`}>
                        <span className="rounded bg-ink/35 px-1">{pct(x.mean, 0)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-2">{GROUP_ORDER.map((g) => <LegendSwatch key={g} color={GROUP_COLOR[g]} label={g} />)}</div>
        </Card>
        <Callout kind="info" className="mt-6" title="Why SHAP share and the ablation can disagree">
          Past weather receives {pct(s.groups.find((x) => x.horizon === 24 && x.group === "past weather")!.mean, 0)}–
          {pct(s.groups.find((x) => x.horizon === 72 && x.group === "past weather")!.mean, 0)} of the credit, yet removing it barely changes
          accuracy (see Performance). Past temperature and humidity carry much the same seasonal signal as the calendar and PM2.5 inputs,
          so the model can swap one for another. Whether an input adds value is answered by the ablation, not by its SHAP share.
        </Callout>
      </Section>

      <Section kicker="Stability" title="Are the explanations reliable?"
        intro="The model was refit on each of the four CV folds and explained each time. If the rankings changed a lot between folds, the explanation would not be trustworthy.">
        <div className="grid gap-4 sm:grid-cols-3">
          {HORIZONS.map((hh) => {
            const a = ff.find((x) => x.horizon === hh)!, b = sp.find((x) => x.horizon === hh)!;
            return <StatTile key={hh} label={`${hh} h · rank agreement between folds`} accent="leaf" value={num(a.spearman_mean, 2)}
              sub={<>Spearman (min {num(a.spearman_min, 2)}); top-10 overlap {pct(a.top10_overlap_mean, 0)}. Agreement with permutation importance: {num(b.spearman_mean, 2)}.</>} />;
          })}
        </div>
        <p className="mt-4 text-sm text-ink-3">Spearman rank correlation runs from −1 to 1; values near 0.9 mean the same inputs rank high in every fold.</p>
      </Section>

      <Section className="bg-white" kicker="Dependence" title="How forecast wind changes the prediction"
        intro={topWeather ? <>At every horizon, the most-used weather input is <strong>{featureLabel(topWeather.feature).toLowerCase()}</strong>. The panels below show, for each validation forecast, the input's value (x) against its SHAP contribution (y), 72 h ahead.</> : null}>
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Card className="p-4 sm:p-5">
            <img src="/figures/shap_dependence_h72.png" alt="Three scatter panels for the 72-hour model. Left: forecast mean wind speed; below about 4 km/h the SHAP contribution is +10 to +30 µg/m³, above it negative. Middle: forecast temperature; cold target hours push predictions up, hot ones down. Right: forecast day–night temperature range; ranges above about 11 °C push predictions up."
              className="w-full rounded-lg" loading="lazy" />
            <p className="mt-2 text-xs text-ink-3">Figure generated by <code>src/explain.py</code> (CV validation rows, 4 folds). Wind speed in km/h, temperature in °C.</p>
          </Card>
          <div className="space-y-4">
            <Card className="p-5"><p className="font-semibold text-ink">Calm air → higher forecast</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">When forecast wind is below about 4 km/h, the model adds roughly 10–30 {UNIT}; stronger wind lowers the forecast.</p></Card>
            <Card className="p-5"><p className="font-semibold text-ink">Cold, clear days → higher forecast</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">Low forecast temperatures and a large day–night temperature swing (typical of clear, stable winter weather) push predictions up.</p></Card>
            <Callout kind="warning" title="A pattern the model learned, not proof">
              These shapes match the usual picture of winter smog (stagnant air and temperature inversions), but they describe the model's
              behaviour, not measured causes.
            </Callout>
          </div>
        </div>
      </Section>

      <Section kicker="Interpretation" title="Why season and recent PM2.5 dominate">
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5"><p className="font-semibold text-ink">Recent PM2.5 (24 h ahead)</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">Pollution changes gradually, so the current level is the best single clue for tomorrow. It is the top input at 24 h and fades with horizon.</p></Card>
          <Card className="p-5"><p className="font-semibold text-ink">Time of year (48–72 h ahead)</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">Two to three days out, the current level says less, and the season (winter build-up vs monsoon wash-out) becomes the strongest prior.</p></Card>
          <Card className="p-5"><p className="font-semibold text-ink">Forecast weather fine-tunes it</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">Within a season, forecast wind and temperature for the target day adjust the prediction, which is where the 48–72 h gain in the ablation comes from.</p></Card>
        </div>
      </Section>
    </>
  );
}

/** Responsive horizontal bars (HTML): label above the bar on phones, beside it on wider screens; ±sd whisker; value printed. */
function ShapBars({ rows }: { rows: { feature: string; label: string; group: Shap["features"][number]["group"]; shap_mean: number; sd: number }[] }) {
  const max = Math.max(...rows.map((r) => r.shap_mean + r.sd)) * 1.05;
  const p = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.feature} className="grid gap-1 sm:grid-cols-[230px_1fr] sm:items-center sm:gap-3"
          title={`${r.label}: ${num(r.shap_mean, 2)} ± ${num(r.sd, 2)} ${UNIT} (${r.group})`}>
          <span className="text-[13px] leading-tight text-ink-2 sm:text-right">{r.label}</span>
          <div className="flex items-center gap-2">
            <div className="relative h-4 flex-1">
              <div className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: p(r.shap_mean), background: GROUP_COLOR[r.group] }} />
              <div className="absolute top-1/2 h-px -translate-y-1/2 bg-ink" style={{ left: p(r.shap_mean - r.sd), width: `calc(${p(r.shap_mean + r.sd)} - ${p(r.shap_mean - r.sd)})` }} aria-hidden />
              <div className="absolute top-0.5 h-3 w-px bg-ink" style={{ left: p(r.shap_mean + r.sd) }} aria-hidden />
            </div>
            <span className="w-10 shrink-0 text-right text-xs font-medium tabular text-ink">{num(r.shap_mean, 1)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
