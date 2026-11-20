# Weather-Aware PM2.5 Forecasting for Lahore: A Chronological Evaluation of Baselines, Gradient Boosting and Prediction Intervals

Independent applied ML study. Not novel research: PAQI and others already publish Lahore forecasts.
All numbers below are reproducible with `python run.py all` and `python run.py final` (README).

## 1. Question

Does adding meteorological information improve 24, 48 and 72-hour forecasts of hourly PM2.5 at a
Lahore reference monitor, compared with models that use only past PM2.5 and the calendar, and in which
seasons and conditions?

We split "meteorology" into two parts, because they have different practical meaning:
**past weather** (reanalysis up to the forecast time t) and **forecast weather** (archived numerical
weather forecasts for the target period, issued before t).

## 2. Data and provenance

**PM2.5 (target).** OpenAQ location 8664, "US Diplomatic Post: Lahore" (source StateAir), reference
grade per OpenAQ (instrument model not confirmed), 31.5601° N, 74.3359° E. Downloaded from OpenAQ's
public S3 archive (no key). Hourly values from 2019-05-23 to the last valid reading on 2025-02-18; the
monitor then stopped reporting (reason not verified). It is the only reference-grade monitor in Lahore on
OpenAQ; no other source with verifiable reference-grade history was accessible (State Department archive
unreachable, Zenodo dataset model-derived, low-cost networks a different sensor type). Full source table:
`reports/data_audit.md`.

**Quality.** 7,879 readings carry the −999 missing code. Counting them as data would inflate completeness
from 72% to 88%. We also invalidated 228 negative readings, one stuck-sensor run (67.0 µg/m³ for 120 h,
May 2024) and 20 days whose daily mean was below 10 µg/m³ inside obvious fault episodes (e.g. 1–10 Feb
2020, mean 8 µg/m³ in mid-winter). Valid observed hours: 71.1% of the span, ≈4.1 years. Gaps ≤ 3 h are
linearly interpolated for features only; targets are always real observations. The record has a near-total
outage from March to December 2022. Adequate (≥ 80% complete) seasons: winters 2019-20, 2020-21,
2023-24, 2024-25; monsoons 2019, 2020, 2023, 2024.

**Weather.** Open-Meteo (CC BY 4.0), at the station coordinates:
- *Past weather:* ERA5 reanalysis (temperature, humidity, dew point, wind, precipitation, pressure,
  cloud cover), used only at times ≤ t. ERA5 is produced about five days after real time, so in operation
  it would be replaced by observations or analyses; it carries no future information.
- *Forecast weather:* JMA GSM archived forecasts from the Previous Runs API. `<var>_previous_dayK` is
  "the value predicted 24·K hours before valid time". For horizon h we use K = h/24 + 1, so every
  forecast value was initialised ≥ 24 h before the forecast origin. A run initialised exactly at t would
  not be available at t. Open-Meteo's Historical Forecast API was rejected because it stitches the first
  hours of each run (near-observed weather) and starts in 2022. Boundary-layer height was dropped: it is
  missing in every archive model for Jan–Jun 2024.

## 3. Methods

**Task.** For every hourly origin t and h ∈ {24, 48, 72}, predict the observed PM2.5 at t + h. One
model per horizon (direct strategy). Rows are scored only where the target and PM2.5 at t are both
observed, so every model, including persistence, is compared on identical rows.

**Features.** Set A: PM2.5 lags (0–3, 6, 12, 24, 48, 72, 168 h), rolling means (6, 24, 72, 168 h; NaN
unless ≥ 75% of the window is observed), 24 h max/min/std, 24 h change, number of observations in the
last 24 h, cyclic hour, day-of-week and day-of-year. Set B: A plus ERA5 at t, lags of 3, 6 and 24 h, and
24/72 h aggregates. Set C: B plus JMA forecasts at t + h and 24 h aggregates ending at t + h (mean,
minimum wind, precipitation sum, temperature range, forecast pressure change).

**Leakage control.** Automated tests (`tests/test_leakage.py`) perturb all PM2.5 and ERA5 values after
a time T0 and assert that no feature at origins ≤ T0 changes. They assert that every forecast feature uses
only the lead-time column K = h/24 + 1 and valid times ≤ t + h, and that targets are never interpolated
values. They check that CV and test splits are chronological and disjoint. Deliberately injected leaks
(a 1-hour look-ahead lag, a forecast with too short a lead) make the tests fail.

**Splits.** Hold-out test: origins from 2024-07-01 to 2025-02-18 (monsoon 2024 plus winter 2024-25,
≈92% complete). Development: everything whose target falls before 2024-07-01. Validation is an
expanding window with four folds, each validating on one July–June "pollution year" (2020-21, 2021-22,
2022-23, 2023-24). Training origins end ≥ 72 h before each validation block, and validation targets may
not cross into the next block or the test period. Fold 3 is small because of the 2022 outage.

**Models.** Baselines: persistence (value at t; for these horizons "same hour yesterday" is identical
to persistence), mean of the last 24 h, and weekly seasonal-naive (value at t + h − 168 h, falling back to
persistence when missing). Ridge regression (median imputation with missing indicators and
standardisation fit on training rows only; α ∈ {0.1, 1, 10, 100}). LightGBM with L1 (median) loss: a
grid of 8 configurations (num_leaves {15, 63} × min_child_samples {50, 200} × trees {300, 800}),
learning rate 0.03, row and column subsampling 0.8, seed 42, deterministic mode. Configurations are
chosen per horizon and feature set by mean CV MAE, so tuned CV scores are slightly optimistic; the test
set is the unbiased check.

**Intervals.** LightGBM quantile models (10th, 50th, 90th percentiles; nominal 80% interval) with the
selected configuration of the best feature set. Split-conformal (CQR) adjustment: the interval is widened
by Q, the conformal quantile of max(q10 − y, y − q90) computed on the previous out-of-sample year. In CV,
fold k uses fold k − 1; for the test, fold 4 is used.

**Metrics.** MAE, RMSE, bias (mean of prediction − observation), MAE skill vs persistence
(1 − MAE/MAE_persistence), and R² as a secondary metric only. Reported as mean ± sd over the four CV folds,
and separately by season of the target time and for high-pollution episodes (target ≥ the 90th percentile
of that fold's training targets).

## 4. Results

Full tables, generated from `experiments/` by `python run.py report`: `reports/results_tables.md`
(T1–T7). Errors are in µg/m³; skill is MAE skill vs persistence.

**Cross-validation (T1, mean ± sd over 4 folds).**

| h | persistence MAE | ridge_A | ridge_C | lgbm_A | lgbm_B | lgbm_C |
|---|---|---|---|---|---|---|
| 24 | 58.0 ± 5.6 | 0.111 ± 0.011 | 0.136 ± 0.034 | 0.149 ± 0.044 | 0.180 ± 0.027 | **0.218 ± 0.031** |
| 48 | 64.1 ± 5.6 | 0.137 ± 0.016 | 0.182 ± 0.028 | 0.161 ± 0.053 | 0.185 ± 0.043 | **0.249 ± 0.044** |
| 72 | 70.1 ± 6.9 | 0.170 ± 0.032 | 0.208 ± 0.020 | 0.196 ± 0.020 | 0.222 ± 0.026 | **0.289 ± 0.022** |

The 24 h mean and the weekly seasonal-naive baseline do not beat persistence (except the 24 h mean at
72 h, skill 0.05). In CV, every learned model beats persistence in every fold, and skill grows with
horizon because persistence degrades faster than the models do.

**Hold-out test (T2, single run, 2024-07-01 → 2025-02-18, ≈5,400 origins per horizon).**

| h | persistence MAE | ridge_A | ridge_C | lgbm_A | lgbm_B | lgbm_C | best RMSE |
|---|---|---|---|---|---|---|---|
| 24 | 62.8 | 0.133 | **0.172** | 0.158 | 0.150 | **0.172** | ridge_C 86.1 (persistence 106.0) |
| 48 | 72.7 | 0.168 | 0.213 | 0.175 | 0.175 | **0.231** | ridge_C 91.9 (persistence 117.2) |
| 72 | 75.9 | 0.179 | 0.200 | 0.167 | 0.176 | **0.244** | ridge_C 96.0 (persistence 119.7) |

Test skill is in the same range as CV. Errors are larger in absolute terms because the test winter
(2024-25) was severe: 15% of test hours exceed the development 90th percentile of about 291 µg/m³. LightGBM
with forecast weather has the lowest MAE at 48 and 72 h. At 24 h it ties with ridge_C. Ridge_C has the
lowest RMSE at every horizon, because the L1-trained LightGBM predicts the conditional median and
underestimates peaks (mean bias −22 to −24 µg/m³ on test).

### 4.1 Ablation: does weather help?

- **Forecast weather (C vs B):** yes at 48 and 72 h, consistently. LightGBM test MAE falls from 60.0 to 55.9
  (48 h) and from 62.5 to 57.4 (72 h). CV gains are similar (6–7 skill points) and larger than the fold-to-fold
  spread and the tuning sensitivity (< 0.3 µg/m³ between neighbouring configurations). At 24 h the gain is
  small in CV (+0.04) and absent on the test set for LightGBM (52.9 → 52.0 from A to C).
- **Past weather (B vs A):** small and inconsistent. +1–2 skill points in CV for ridge and +2–3 for LightGBM, but zero
  or negative for LightGBM on the test set. Recent PM2.5 already summarises most of what past weather
  carries.
- **By season (T3, T7):** in CV, forecast weather adds most in winter (LightGBM skill 0.15 → 0.22 at 24 h,
  0.18 → 0.31 at 72 h) and pre-monsoon. In October (post-monsoon) it adds nothing in CV (0.21 → 0.18 at
  72 h), plausibly because crop-residue burning drives October peaks and is not in the inputs (inference,
  not tested). On the test set, the monsoon gain is clear at all horizons (0.22 → 0.25 at 24 h); the winter
  gain is large at 48–72 h (0.16 → 0.22, 0.12 → 0.23) and small at 24 h (0.16 → 0.17).

### 4.2 What the model uses (SHAP, CV folds only)

TreeSHAP values for LightGBM-C, computed with LightGBM's built-in `pred_contrib`, on 3,000 validation rows
per fold (`src/explain.py`; figures `shap_top15.png`, `shap_group_shares.png`, `shap_dependence_h72.png`).

- **Stability.** Feature rankings agree well across the four folds: Spearman 0.88 / 0.89 / 0.91 at
  24 / 48 / 72 h (minimum 0.82), Kendall 0.70–0.74, top-10 overlap 68–75%. SHAP ranks also agree with
  permutation importance on the same rows (Spearman 0.80 / 0.76 / 0.64, top-10 overlap 80–90%).
- **Top features.** At 24 h, current PM2.5 (`pm_lag0`) dominates, followed by day-of-year and PM2.5 24 h
  earlier. At 48–72 h, day-of-year (seasonality) leads. The highest-ranked weather input at every horizon is
  the **forecast mean wind speed over the target day**, followed by forecast temperature and diurnal
  temperature range.
- **Dependence (72 h).** The model raises its forecast by 10–30 µg/m³ when forecast wind is below about
  4 km/h, and lowers it when wind is higher. It also raises forecasts for cold target hours and for a large
  forecast diurnal temperature range (clear, stable conditions). These patterns fit the usual
  stagnation and inversion picture of winter smog, but SHAP shows what the model uses, not causes.
- **Group shares vs ablation.** Past weather receives 15–22% of total |SHAP|, yet removing it barely
  changes accuracy (§4.1). Correlated inputs share credit: past temperature and humidity carry the same
  seasonal signal as the calendar and PM2.5 features, so the model can swap one for another. The ablation,
  not the SHAP share, is the evidence for whether an input adds value. Forecast weather receives 26–31% of
  the credit, and the ablation confirms it adds value at 48–72 h.

## 5. Prediction intervals

Raw LightGBM quantile intervals (nominal 80%) under-cover, increasingly with horizon. CV folds 2–4:
75%, 71%, 62% at 24/48/72 h; test: 78%, 74%, 65%. The split-conformal adjustment, calibrated on the
previous out-of-sample year, restores average coverage: CV 82%, 82%, 82%; test **79%, 79%, 78%**. Mean test
width is 154, 160 and 149 µg/m³, with a 3–26 µg/m³ widening at test time (T5, T6).

Coverage is only marginal, not per-season. On the test set at 72 h the adjusted interval covers 86% in
monsoon but 72% in winter (T5). The interval is adaptive (≈ 60–70 µg/m³ wide in monsoon, ≈ 210–240 µg/m³
in winter), but a single global conformal offset cannot fix seasonal miscalibration. Season-wise
(Mondrian) conformal calibration would be the obvious next step; it was not attempted.

## 6. Error analysis

- **Seasons.** MAE is 3–4× higher in winter than in the monsoon for every model, e.g. LightGBM-C on test
  at 24 h: 78 vs 20 µg/m³. Relative skill is similar across seasons (T3), so the absolute error is driven by
  the level and variability of PM2.5, not by a season-specific failure.
- **High-pollution episodes** (target ≥ 90th percentile of training targets; CV thresholds 254–281,
  test threshold ≈ 291 µg/m³). This is the main weakness. All models underpredict episodes heavily. On test
  at 24 h the bias is −159 (LightGBM-C), −125 (ridge-C) and −73 (persistence) µg/m³. LightGBM is no better
  than persistence during episodes (skill −0.08 to −0.01 at 24–72 h); ridge-C is slightly better (+0.10 at
  24 and 48 h, +0.02 at 72 h). Outside episodes, LightGBM-C has skill 0.32–0.39 (T4). The models are useful
  for typical conditions and not for the extreme days that matter most for health warnings.
- **Worst days.** In CV, nine of the ten worst 24 h forecast days were December–January smog days with daily means
  of 430–510 µg/m³, underpredicted by 164–245 µg/m³ (the tenth, 2020-12-08, had large errors in both directions) (`experiments/worst_days.csv`). On test, the
  November 2024 episode (daily means 500–620 µg/m³) is forecast at ≈ 250–300 µg/m³
  (`reports/figures/test_timeseries.png`).
- **Bias over time.** The monthly bias of LightGBM is near zero in summer and strongly negative in severe
  winters, worst in December 2021 (≈ −100 to −130 µg/m³). That month follows a month with no data
  (November 2021 0% complete), so the lag features carried no recent history
  (`reports/figures/monthly_bias.png`).

## 7. Limitations

1. **One monitor.** All results are for a single point in central Lahore and say nothing about other
   parts of the city.
2. **Short, gappy record.** About 4.1 valid years, a 10-month outage in 2022, and one test winter and one
   test monsoon. The test results rest on a single season of each kind; CV adds three or four more
   seasons but with overlapping training data.
3. **Historical only.** The monitor stopped in Feb 2025, so the models cannot be validated on, or run for,
   later periods.
4. **Sensor type and labelling.** Reference grade per OpenAQ. The instrument model, any provider
   correction, and whether timestamps mark the start or end of the hour are unverified (at most a 1 h shift).
5. **Weather inputs.** Grid-cell values (ERA5 about 25 km, JMA GSM coarser) at one point. ERA5 latency
   means "past weather" stands in for real-time observations. Boundary-layer height, likely important, was
   unavailable for part of the record and was dropped. No emissions or fire data are used.
6. **Tuning optimism.** Configurations were chosen on the CV folds, so CV scores for tuned models are
   slightly optimistic. The hold-out test was run once, after freezing (`experiments/final/RUN_LOCK.json`).
7. **Target choice.** Hourly PM2.5 at exactly t + h is noisy. Daily-mean targets would give smaller errors
   but answer a different question.

## 8. Conclusions

On this single reference monitor, simple learned models (ridge regression and LightGBM) beat
persistence by about 17–24% in MAE at 24–72 h on a held-out monsoon and winter (2024-25), consistent with
4-fold chronological CV. Archived numerical weather forecasts, used without leakage (issued ≥ 24 h before
the forecast origin), are the only weather input with a consistent benefit: about 4–6 µg/m³ lower MAE at
48–72 h, mostly in winter. Past weather adds little once recent PM2.5 is known. Split-conformal
calibration turns badly under-covering quantile intervals into intervals with close to nominal average
coverage, but not uniform coverage across seasons. The models remain poor at the most severe smog
episodes, underpredicting them by roughly 125–170 µg/m³ on average. That is the main gap any practical use
would have to close, for example with emission or fire information, which this study did not include.

A demo FastAPI service (`app/main.py`) serves the frozen models for archived origins and reproduces
the locked hold-out predictions exactly. It is a packaging exercise, not an operational forecast.

These are modest, single-site results from an independent applied study. They are not a new method and
not an operational forecast.
