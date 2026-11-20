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

<!-- RESULTS SECTIONS ARE FILLED IN FROM experiments/ AFTER STAGES 3-5 -->
