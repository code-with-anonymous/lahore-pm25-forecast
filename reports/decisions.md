# Decisions log

One line per decision: date | decision | reason.

- 2026-11-20 | Python 3.14.8 venv instead of 3.11 | Only 3.14 installed; all pinned deps install and import cleanly. Owner approved.
- 2026-11-20 | Makefile targets delegate to `run.py` | `make` is not installed on the owner's Windows machine; `python run.py <target>` is the equivalent.
- 2026-11-20 | Timezone = Asia/Karachi (UTC+5, no DST) for all series | One zone avoids silent UTC/local misalignment; sources are converted on load.
- 2026-11-20 | Local git only; no remote push | Owner will create the GitHub repo later.
- 2026-11-20 | D-1 Ground truth = OpenAQ location 8664 (US Diplomatic Post Lahore, reference grade) only | Only reference monitor within ~50 km on OpenAQ; 5.8 y span. Low-cost networks are a different sensor type and not needed.
- 2026-11-20 | D-2 Download via OpenAQ public S3 archive, not API | API v3 requires a key (verified: HTTP 401 without it); S3 archive is public (docs.openaq.org/aws/about).
- 2026-11-20 | D-3 Did not use the OpenAQ Explorer's embedded tiles key | It belongs to the Explorer app; owner should use their own key.
- 2026-11-20 | D-4 Zenodo 18673725 excluded | Model-derived (CAMS via Open-Meteo per record), CLAUDE.md forbids mixing with station data.
- 2026-11-20 | D-5 Value −999 treated as missing at load time; raw value kept in *_readings.parquet with is_sentinel flag | Exact repeated code (7,879×), nothing else below −10; standard AirNow/StateAir missing code (convention unverified in official docs).
- 2026-11-20 | D-6 Identical-value runs ≥ 24 h = stuck sensor, excluded from valid hours; 6–23 h only flagged | One 120 h run at 67.0 (2024-05-31) is clearly instrument failure; short runs can be real at integer resolution.
- 2026-11-20 | D-7 Hour label = source timestamp floored to the hour | OpenAQ file times carry +05:00 offset; start/end-of-period convention unverified, ≤1 h effect.
- 2026-11-20 | D-8 Proposed test window 2024-07-01 → 2025-02-18 (not "last 18% of span") | Last-18% window starts in Feb 2024 and is 73.5% complete; proposed window is 91.9% complete, ≈15% of valid hours, contains monsoon 2024 + winter 2024-25. Pending owner confirmation at Gate 1.
- 2026-11-20 | Gate 1: owner confirmed GO (24/48/72 h), test window 2024-07-01 → 2025-02-18, suspect days invalid | Owner reply "Yes, GO as proposed".
- 2026-11-20 | D-9 Future weather = Open-Meteo Previous Runs API, JMA GSM, `<var>_previous_day{h/24+1}` | Docs: previous_dayK = "value predicted 24·K hours before valid time"; JMA GSM is the only model the docs list with history from 2018 (verified non-null 2019–2025). K = h/24+1 means every value used was initialised ≥ 24 h before origin t (a run initialised exactly at t is not yet published at t).
- 2026-11-20 | D-9b Historical Forecast API rejected | Docs: "Each run's first few hours are stitched into a continuous hourly timeseries" (≈0–6 h lead) and coverage "from 2022 onwards": using its value at t+h would be near-observed future weather = leakage.
- 2026-11-20 | D-10 Past weather = ERA5 (Open-Meteo Historical Weather API), only at times ≤ t | Gap-free reanalysis. Caveat: ERA5 is produced ~5 days after real time, so operationally it stands in for station/analysis observations at t (not a future-information leak, but a latency assumption). Stated in report.
- 2026-11-20 | D-11 Invalid PM2.5: negative values (228) and whole days with daily mean < 10 µg/m³ (20 days, all inside the fault episodes found in the audit) and stuck runs ≥ 24 h | Non-physical / instrument fault; kept in raw, flagged with invalid_reason.
- 2026-11-20 | D-12 boundary_layer_height dropped | Missing Jan–Jun 2024 in every Open-Meteo archive model (era5, era5_seamless, era5_land, ecmwf_ifs, best_match); would be missing for one whole CV fold.
- 2026-11-20 | D-13 Interpolation only for gaps ≤ 3 h, features only; targets/evaluation use observed values only | CLAUDE.md rule 4. Completeness: raw 72.3% → valid obs 71.1% → with ≤3 h interpolation 72.8%.
- 2026-11-20 | D-14 CV = 4 expanding-window folds validating on Jul–Jun "pollution years" 2020-21, 2021-22, 2022-23, 2023-24; gap 72 h; val targets must fall before the next block / test | Each validation year contains one monsoon and one winter, same anchor as test (Jul 2024). Fold 3 is small (2022 outage).
- 2026-11-20 | D-15 Three feature sets: A = PM2.5 history + calendar; B = A + ERA5 ≤ t; C = B + archived JMA forecasts | Splits the research question into "does past weather help?" (B vs A) and "do weather forecasts help?" (C vs B).
- 2026-11-20 | D-16 Evaluation rows = observed target AND observed PM2.5 at t | All models (incl. persistence) scored on identical rows.
- 2026-11-20 | D-17 Weekly seasonal-naive falls back to persistence where the value 168 h earlier is missing; "same hour yesterday" not listed separately | For h ∈ {24,48,72} the latest same-hour value known at t is the value at t, i.e. identical to persistence.
- 2026-11-20 | D-18 Tuning grids extended once after round 1 | Round 1: ridge α optimum at the grid edge (100) and LightGBM at its most-regularised corner. Ridge grid extended to 1e3–1e5 (interior optimum at 1e3–1e4; 1e5 worse at all horizons). LightGBM round 2 adds num_leaves {7,15} × min_child_samples {200,500} × trees {150,300}; 15 configs in total. Selection still on CV folds only; test untouched.
- 2026-11-20 | D-19 LightGBM uses L1 (median) loss; its negative mean bias is expected, not a bug | The median is below the mean for right-skewed PM2.5, so mean error is negative while MAE is minimised. Reported alongside ridge (squared loss, near-zero bias).
- 2026-11-21 | D-20 Tuning stopped after round 2 | Best vs second-best LightGBM config differ by < 0.3 µg/m³ CV MAE in every (horizon, feature set); all 15 configs within ~3 µg/m³. Some selections still sit at a grid corner (7 leaves / 500 min-child), but the sensitivity is far below the A→C ablation effect (4–7 µg/m³), so further search would not change conclusions.
