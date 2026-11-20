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
