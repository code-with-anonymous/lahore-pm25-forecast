# lahore-pm25-forecast

Independent applied ML study: 24/48/72-hour PM2.5 forecasts for one reference monitor in Lahore
(US Diplomatic Post, via OpenAQ), with chronological evaluation, persistence/seasonal baselines, ridge
and LightGBM models, a weather ablation and quantile prediction intervals.

- **Live site (archive mode): https://lahore-pm25-forecast.vercel.app**
- Technical report: [reports/technical_report.md](reports/technical_report.md)
- Data audit: [reports/data_audit.md](reports/data_audit.md)
- Every design decision and its reason: [reports/decisions.md](reports/decisions.md)
- Model card: [MODEL_CARD.md](MODEL_CARD.md)

**Hold-out result (2024-07-01 → 2025-02-18, run once):** LightGBM with archived weather forecasts beats
persistence by 17% / 23% / 24% MAE at 24 / 48 / 72 h. Weather forecasts help at 48–72 h; past weather adds
little. Conformal-adjusted 80% intervals cover 78–79%. All models badly underpredict severe smog episodes.

This is not novel research and not an operational forecast: the monitor stopped reporting in Feb 2025,
and PAQI and others already publish Lahore forecasts.

## Reproduce

Requires Python 3.14 (tested on 3.14.8, Windows 11; the code uses no OS-specific features) and internet
access. No API keys are needed: PM2.5 comes from OpenAQ's public S3 archive and weather from Open-Meteo.

```bash
python -m venv .venv
.venv/Scripts/activate            # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python run.py all                 # download -> audit -> features -> baselines -> models -> intervals -> analysis
python -m pytest -q               # leakage and guard tests
```

`make <target>` does the same where `make` is installed (each target calls `python run.py <target>`).

The hold-out test set is evaluated once, by `python run.py final`. It refuses to run unless
`final.frozen: true` is set, `python -m src.final --freeze` has recorded the config hashes, and
`experiments/final/RUN_LOCK.json` does not exist yet. That lock is committed, so the published numbers come
from that single run.

Run times on a 12-core laptop: download ~2 min, LightGBM grid ~20 min (15 configs x 4 folds x 3 horizons x 3 feature sets), everything else < 3 min.

## Explanations and demo API (optional extras)

```bash
python run.py explain             # SHAP (LightGBM TreeSHAP) per CV fold + stability check -> reports/figures/shap_*.png
python run.py export              # refit the frozen models on dev data -> app/artifacts/ (gitignored)
python -m uvicorn app.main:app --port 8000    # then open http://127.0.0.1:8000/docs
```

`POST /predict` with `{"origin": "2024-11-12T08:00:00+05:00", "horizon": 48}` returns the LightGBM-C
forecast, the conformal 80% interval, persistence, the observed value (if any) and whether the origin is in
the training period or the hold-out test. Only archived origins are served: the monitor stopped in Feb 2025,
so this is a demo, not a live forecast. Exported models reproduce the locked hold-out predictions exactly
(checked in `tests/test_api.py`).

## Web frontend

A React + TypeScript site (`web/`) presents the study: an overview, a Forecast Explorer that replays archived
forecasts through the API, air-quality insights, model performance, explainability, uncertainty and methodology.
It is a **historical demonstration**; the monitor stopped in Feb 2025, so nothing is live.

```bash
python run.py webdata             # export results to web/public/data (read-only; never touches experiments/)
python run.py export              # models for the API (once)
cd web && npm ci && npm run build && cd ..
python -m uvicorn app.main:app --port 8000     # site at http://127.0.0.1:8000, API docs at /docs
```

For development with hot reload, run the API as above and `cd web && npm run dev` (http://localhost:5173 proxies
the API). Aggregated web data is committed; the two hourly files (`obs_hourly.json`, `test_hourly.json`) are not,
because they are close to raw observations, so run `python run.py webdata` after the pipeline. Without the API the
Explorer falls back to the archived hold-out predictions, which are identical values from the same frozen models.

### Archive deployment (Vercel)

The public site is a static **archive-mode** build: no Python server; the Forecast Explorer reads the saved
hold-out test-run predictions (identical to the API's values, checkable with `python -m src.verify DATE HOUR`)
and only offers test-window dates. It ships the test-period hourly files (Jul 2024 – Feb 2025 plus 7 days before)
but not the full 2019–2025 hourly record, and neither is committed to git. It is deployed from the local build,
not from GitHub (automatic Git builds are disconnected):

```powershell
powershell -ExecutionPolicy Bypass -File web\deploy-archive.ps1
```

## Layout

```
src/download.py   OpenAQ S3 archive -> data/raw (write-once)
src/load.py       standardise to hourly Asia/Karachi, µg/m³, n_raw_readings; −999 = missing
src/audit.py      duplicates, implausible values, flat-lines, gaps, completeness, seasons
src/weather.py    Open-Meteo ERA5 (past) + JMA GSM archived forecasts (future, lead >= h + 24 h)
src/clean.py      invalidate faults, interpolate gaps <= 3 h (features only)
src/features.py   lags, rolling stats, calendar, weather; direct targets per horizon
src/splits.py     expanding-window CV (gap 72 h) + fixed hold-out test
src/baselines.py  persistence, 24 h mean, weekly seasonal-naive, ridge
src/models.py     LightGBM (L1) with a small documented grid
src/intervals.py  quantile LightGBM + split-conformal (CQR) adjustment
src/analysis.py   errors by season, episodes, worst days, bias over time
src/final.py      one-shot hold-out evaluation
src/report.py     results tables generated from experiments/
src/explain.py    SHAP per fold, rank stability, permutation importance, group shares
src/export.py     frozen models + feature store for the API
src/webdata.py    results -> JSON for the website (read-only)
app/main.py       FastAPI demo (/health, /info, /predict) + serves web/dist at /
web/              React/TypeScript/Tailwind/Recharts frontend
tests/            leakage tests (including injected-leak checks), final-run guard tests, API tests
```

## Data and licences

- PM2.5: OpenAQ location 8664 ("US Diplomatic Post: Lahore", source StateAir). Attribution: OpenAQ and the
  US Department of State. OpenAQ requires attribution and asks users to follow provider terms; the
  StateAir licence is not stated on OpenAQ (unverified; US-government data is usually public domain).
- Weather: Open-Meteo (CC BY 4.0), ERA5 reanalysis and JMA GSM forecasts.
- Raw data is not committed (`data/` is gitignored); `python run.py download` and
  `python run.py features` re-fetch it.
