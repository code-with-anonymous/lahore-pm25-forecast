# Project: lahore-pm25-forecast

Independent applied ML study: weather-aware PM2.5 forecasting for Lahore (24/48/72h) with chronological evaluation, baselines, gradient boosting and quantile prediction intervals.

Owner: final-year CS student. This is for MS applications and remote ML jobs, so the owner must be able to defend every decision. Record the reasoning for each choice briefly in `reports/decisions.md`.

## Core definition

- Target: PM2.5 in µg/m³ (NOT AQI). Derive AQI only for display, using a documented method.
- Research question: does adding meteorology improve 24/48/72h PM2.5 forecasts over PM2.5-history-only models, and in which seasons/conditions?
- Scope: ground-station data only. Satellite/reanalysis data (CAMS etc.) is a different data type. Never mix it with station data. If used at all, label it "model-derived" and evaluate it separately.
- Out of scope unless the core is finished: deep learning, dashboards, SHAP, API.

## Non-negotiable rules

1. Chronological splits only. Use rolling-origin / expanding-window CV with a gap >= forecast horizon between train and validation.
2. No leakage. For target time t+h use only information available at t. Future observed weather is forbidden as a feature. Allowed: weather observed up to t, or archived forecasts issued at or before t. Record which type is used. Maintain automated leakage tests in `tests/test_leakage.py`.
3. Fit all preprocessing on training data only.
4. Never impute long gaps and treat them as truth. Interpolate only gaps <= 3h, flag them, and report completeness before and after.
5. Always include persistence and seasonal-naive baselines. Beating them is a result, not a given.
6. Report per horizon, mean ± spread across folds, and separately for winter, monsoon/summer and high-pollution episodes. Primary metrics: MAE, RMSE, bias, skill vs persistence, interval coverage and width. No MAPE. R² is secondary only.
7. Fixed seeds, config-driven (`configs/*.yaml`), one-command reproduction via Makefile.
8. The final hold-out test set is evaluated exactly once, via `make final`, after configs are frozen. Code must refuse to evaluate it otherwise.
9. Never invent data, station facts, API behaviour, coverage or citations. Verify against current official docs (fetch them); otherwise label "unverified". Never commit keys or raw data.
10. Do not call this novel research. PAQI already publishes Lahore forecasts. Honest framing: an independent applied study.

## Go / no-go (working targets, not published standards)

- GO: ~2+ years of usable ground data, ~80% completeness in evaluation periods, at least one full winter in the test set.
- NARROW: 1-2 years or only one winter. Use one station, horizons 24/48h and smaller claims.
- SWITCH: under ~1 year or large unrepairable gaps. Stop and tell the owner.

## Token economy (important)

- Use scripts in `src/`, not notebooks. Never print dataframes > 20 rows. Write to files and print a 5-line summary.
- Don't re-read files you just wrote. Edit with small diffs. Don't regenerate whole files.
- Run tests with `-q`. Commit after each stage with a clear message.
- At the end of every stage, overwrite `STATUS.md` with: done, results (<= 15 lines), exact next steps, open questions. If context or usage seems low, update `STATUS.md` immediately.
- Gate summaries <= 25 lines. No motivational text.

## Layout

```
data/raw        never edited, gitignored
data/interim
src/
configs/
tests/
reports/        data_audit.md, decisions.md, figures/, technical_report.md
experiments/
app/            optional
STATUS.md
NEEDS_FROM_USER.md
Makefile
README.md
```

## Stack

Python 3.11, pandas, numpy, pyarrow, scikit-learn, lightgbm, matplotlib, pyyaml, pytest, requests, python-dotenv.
