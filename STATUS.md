# STATUS (final, 2026-11-21)

**Done:** Stages 0–5. Hold-out test evaluated once (`experiments/final/RUN_LOCK.json`). 15 tests pass.
Report: `reports/technical_report.md`; tables: `reports/results_tables.md`; decisions: `reports/decisions.md`.

**Results (hold-out test, MAE skill vs persistence):**
- LightGBM-C: 0.17 / 0.23 / 0.24 at 24 / 48 / 72 h. Ridge-C: 0.17 / 0.21 / 0.20 (best RMSE at every horizon).
- Ablation: archived weather forecasts help at 48–72 h (LightGBM MAE −4 to −6 µg/m³), mostly in winter; past weather adds ~nothing.
- Intervals: raw quantile 78 / 74 / 65% coverage → conformal 79 / 79 / 78% (nominal 80%); winter 72 h only 72%.
- Main failure: severe episodes (≥ ≈291 µg/m³) underpredicted by 125–170 µg/m³; LightGBM no better than persistence there.

**What you can honestly claim (CV/SOP):**
- Built an independent applied ML study forecasting hourly PM2.5 at a Lahore reference monitor 24–72 h ahead.
- Audited the ground-truth data: found 7.9k missing-value codes that would have inflated completeness from 72% to 88%, plus instrument faults.
- Designed leakage-safe inputs: archived weather forecasts issued ≥ 24 h before each forecast, verified by automated tests that fail on injected leaks.
- Evaluated chronologically (4-fold expanding-window CV plus a single, locked hold-out run) against persistence and seasonal baselines.
- Showed that weather forecasts, not past weather, add skill at 48–72 h (about 6–7 skill points in CV).
- Calibrated prediction intervals with split-conformal adjustment (62–75% → about 80% coverage) and reported where calibration still fails.
- Reported the main limitation openly: models underpredict severe smog episodes.
- Suggested one-liner: "Independent applied ML study: 24–72 h PM2.5 forecasting for Lahore (Python, LightGBM, scikit-learn) with leakage-tested archived weather forecasts, chronological validation, ablation and conformal prediction intervals."

**Do NOT claim:** novelty or "research", an operational or real-time system (the API is a demo on archived data), SHAP as causal evidence, city-wide forecasting, deep learning, accurate severe-episode forecasting, or AQI forecasting.

**Optional extras (done 2026-11-21):** SHAP with fold-stability check (rank Spearman 0.88–0.91 across folds; top weather input = forecast wind speed), and a demo FastAPI `/predict` on archived origins (`python run.py export`, then `python -m uvicorn app.main:app`); 21 tests pass.
- Extra CV claims: "Explained the model with TreeSHAP and checked explanation stability across folds" and "Packaged the frozen model as a FastAPI service with tests that verify it reproduces the evaluated predictions".

**Web frontend (done 2026-11-27):** `web/` (React/TypeScript/Tailwind/Recharts): overview, Forecast Explorer (live API calls with archived fallback), Air Quality, Performance, Explainability, Uncertainty, Methodology. Build: `python run.py webdata`, `cd web && npm ci && npm run build`, then `python -m uvicorn app.main:app` and open http://127.0.0.1:8000. Desktop and 375 px mobile layouts checked; 22 tests pass.
- Extra claim: "Built a React/TypeScript frontend that presents the study's results and replays archived forecasts through the FastAPI service."

**Live (2026-11-28):** https://lahore-pm25-forecast.vercel.app (static archive mode on Vercel; redeploy with `web\deploy-archive.ps1`).

**Not done:** season-wise (Mondrian) conformal, AQI display, deep learning.

**Open items for owner:** read and own every decision in `reports/decisions.md`; optionally convert the report to LaTeX/PDF; push to GitHub (`lahore-pm25-forecast`).
