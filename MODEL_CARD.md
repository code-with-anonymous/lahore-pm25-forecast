# Model card: lahore-pm25-forecast (LightGBM-C and ridge-C, 24/48/72 h)

## What it is
Direct multi-horizon regressors predicting hourly PM2.5 (µg/m³) at the US Diplomatic Post monitor in Lahore
24, 48 and 72 hours after the forecast origin t. One model per horizon. Inputs: PM2.5 history up to t,
calendar, ERA5 weather up to t, and JMA GSM archived weather forecasts initialised ≥ 24 h before t.
Uncertainty: LightGBM quantile models (10/50/90) with a split-conformal widening (nominal 80% interval).

## Intended use
- A teaching and portfolio artefact demonstrating a leakage-safe forecasting evaluation.
- Retrospective analysis of which inputs help forecast PM2.5 at this site.

## Not intended for
- Public health warnings, operational forecasting or any decision affecting people. The monitor stopped
  reporting in Feb 2025, so the models cannot be run live, and they badly underpredict severe smog episodes.
- Other locations in Lahore or elsewhere (single site, no spatial validation).
- AQI category forecasts (not evaluated; AQI breakpoints differ between countries).

## Performance (hold-out test 2024-07-01 → 2025-02-18, run once)
| h | Persistence MAE | LightGBM-C MAE (skill) | Ridge-C MAE (skill) | 80% interval coverage (CQR) |
|---|---|---|---|---|
| 24 | 62.8 | 52.0 (0.17) | 52.0 (0.17) | 79% |
| 48 | 72.7 | 55.9 (0.23) | 57.2 (0.21) | 79% |
| 72 | 75.9 | 57.4 (0.24) | 60.7 (0.20) | 78% |

## Known failure modes
- **Severe episodes** (≥ ≈291 µg/m³): mean underprediction of 125–170 µg/m³; LightGBM no better than
  persistence there.
- **Interval coverage is uneven across seasons**: 72 h winter 72% vs monsoon 86% (nominal 80%).
- **After data gaps**: lag features are missing; errors rise (e.g. December 2021 after an empty November).
- **LightGBM (L1 loss) predicts the conditional median**: mean bias around −20 µg/m³; use ridge-C if mean-unbiased
  or lower-RMSE forecasts matter.

## Data
OpenAQ location 8664 (US Department of State, StateAir), reference grade per OpenAQ, 2019-05-23 → 2025-02-18,
about 4.1 valid years after removing −999 codes and instrument faults. Weather from Open-Meteo (CC BY 4.0).
See `reports/data_audit.md`.

## Explanations
TreeSHAP on CV folds (stable across folds, Spearman 0.88–0.91): current PM2.5 and seasonality dominate; the
most-used weather input is forecast mean wind speed over the target day (low wind raises the forecast).
SHAP shows what the model uses, not causes. See technical report §4.2.

## Serving
`app/main.py` (FastAPI) serves these exact models for archived origins only (`POST /predict`). It returns the
period label (in-training vs hold-out) so in-sample predictions are not mistaken for out-of-sample skill.

## Ethics and limits
PM2.5 exposure matters for health. Underprediction of extreme days is the most consequential error and is
reported prominently. No personal data is used.

## Reproduce
`python run.py all`, then `python run.py final` (already run once; the lock is committed). See README.
