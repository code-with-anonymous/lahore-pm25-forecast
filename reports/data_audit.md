# Data audit (Stage 1)

Date: 2026-11-20. Reproduce: `python -m src.download openaq_s3 8664 && python -m src.load && python run.py audit`.
Tables: `reports/audit/`. Figures: `reports/figures/`.

## 1. Source table

| Source | Operator | Sensor type | Raw / corrected | Coordinates | Actual first / last valid | Freq | Access / licence | Used? |
|---|---|---|---|---|---|---|---|---|
| OpenAQ location 8664 "US Diplomatic Post: Lahore" (source shown as "StateAir Lahore") | US Dept of State (via AirNow → OpenAQ) | Reference grade (per OpenAQ Explorer). Instrument model **unverified** (State Dept posts typically use BAM; not confirmed for Lahore) | As reported by provider; OpenAQ docs do not state any correction. −999 missing codes are present in the data | 31.560078, 74.33589 | 2019-05-23 03:00 / **2025-02-18 18:00** PKT (files continue to 2025-03-04 with −999 only) | Hourly | OpenAQ public S3 archive, no key. OpenAQ requires attribution to OpenAQ and to the provider; per-location licence is shown by the API (needs key). StateAir licence **unverified** (US-government data is usually public domain; not confirmed) | **Yes: only ground truth** |
| OpenAQ low-cost sensor locations in Lahore (PurpleAir/AirGradient/PAQI etc., visible on Explorer) | Various | Low-cost | Mostly raw, **unverified** | many | **not checked** | varies | API v3 needs key (free; 60/min, 2,000/h) | No (different sensor type; not needed for GO) |
| PAQI (Pakistan Air Quality Initiative) low-cost network | PAQI (community) | Low-cost | **unverified** | — | **not checked** | — | Archived at NASA ASDC as `Low-Cost-Sensors-AQ_PakAirQuality_1`; access terms **unverified** (Earthdata login likely). No downloadable history found under the name "Hawanama" | No |
| US Consulate Lahore via dosairnowdata.org (State Dept historical CSVs) | US Dept of State | Reference | — | — | — | — | **Unreachable**: DNS fails globally (Cloudflare DoH: "No Reachable Authority", 2026-11-20). Same monitor as 8664 | No (8664 covers it) |
| WAQI/aqicn, IQAir, AQI.in pages | Aggregators | Mixed | Unvalidated (WAQI states data are unvalidated) | — | — | — | Real-time API with token; AQI.in offers a 2024 annual file only | No (re-distribution, AQI-based) |
| Zenodo record 18673725 "Air Quality Dataset for Lahore" | N. Kulkarni | **Model-derived** (CAMS global via Open-Meteo, per record description) | n/a | city point | 2022-08-01 / 2026-02-18 (per record; not downloaded) | **unverified** | Zenodo | **No**: model-derived, never mixed with station data |
| Punjab EPD | Govt of Punjab | Reference (stated) | — | — | — | Daily PDF reports | Not machine-readable | No |

Only one reference-grade monitor is visible within ~50 km of Lahore on OpenAQ Explorer (reference-only filter, inactive locations shown).

## 2. Station audit: OpenAQ 8664 (US Diplomatic Post, Lahore)

| Check | Result |
|---|---|
| Span | 2019-05-23 → 2025-03-04 (5.78 y, 50,703 hourly slots) |
| Readings | 44,516; **0 duplicate timestamps**; 1 reading per hour |
| Missing-value code | **7,879 readings = −999** → treated as missing (decision D-5) |
| Valid completeness | **72.0%** overall (87.8% if −999 were wrongly counted) = **4.17 usable years** |
| Months ≥ 80% complete | 36 / 71 |
| Small negatives (−1…−8) | 228 readings (Jan, Jun, Jul): instrument noise near zero / fault, flagged |
| Zeros | 25 |
| Max | 974 µg/m³ (2025-01-03). Top-10 all 910–974 in Nov–Jan smog episodes: plausible, kept |
| Flat-lined runs ≥ 6 h | 4. One stuck sensor: **67.0 for 120 h from 2024-05-31** (+7 h just before) → excluded from valid hours |
| Suspect low episodes | 20 days with daily mean < 10 µg/m³: **2020-02-01…10** (mean 8, inside winter), 2021-06-26…07-08 (negative means), **2024-01-27…29** (negative means). Not yet removed; see open question |
| Gaps (valid) | 411 × 1 h, 207 × 2–3 h, 188 × 4–24 h, 45 × 1–7 d, 15 × >7 d. Longest **2,867 h (~4 months) from 2022-06-06** |
| Major outage | Mar 2022 → Dec 2022 almost empty (monthly 0–56%) |

Year × month completeness (%):

```
      Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec
2019    .   .   .   . 100  96  98  99  93  78  99  99
2020  100 100  98  90  71  97  87  90  97  98  98  85
2021  100  78  88  76  68  75  53  72  73  66   0  67
2022   97  71   1  50  52  18   0   0   0  56   9  10
2023   68  34  44  65  76  99  68  99  96  99  99  98
2024   92  63  86  40  39   0  96  96  98  99  98  98
2025   96  62   0
```

Seasonal coverage (adequate = season fully in record and ≥ 80% complete):
- Winters (Nov–Feb): **4 adequate**: 2019-20 (99%), 2020-21 (91%), 2023-24 (88%), 2024-25 (89%). Weak: 2021-22 (59%), 2022-23 (31%).
- Monsoons (Jul–Sep): **4 adequate**: 2019 (97%), 2020 (91%), 2023 (88%), 2024 (97%). 2021 66%, 2022 0%.

Figures: `openaq8664_usdp_lahore_availability_heatmap.png`, `_gap_histogram.png`, `_raw_series.png`.

## 3. Go / no-go (CLAUDE.md working targets)

| Criterion | Target | Observed | Met? |
|---|---|---|---|
| Usable ground data | ~2+ years | 4.17 years-equivalent valid hours (two blocks: May 2019–Feb 2022 at 83.7%, Jan 2023–Feb 2025 at 79.3%) | Yes |
| Completeness in evaluation period | ~80% | Default last-18% window (from 2024-02-18): 73.5% ✗. **Proposed test window 2024-07-01 → 2025-02-18: 91.9%** (5,443 valid h ≈ 15% of valid hours) | Yes, with the proposed window |
| ≥1 full winter in test | yes | Winter 2024-25 in proposed window, 97.4% complete Nov 1 → Feb 18 | Yes |

**Verdict: GO (single reference station), with conditions.**

Conditions and limitations that must appear in the report:
1. **Single station.** All results are for one point in central Lahore; no spatial generalisation.
2. **Historical study only.** The monitor stopped reporting valid data on 2025-02-18 (reason **unverified**). The model cannot be evaluated on, or run live for, 2025-26. Any API would be a demo on archived data.
3. **2022 outage** splits the record into two blocks; lag/rolling features will be undefined across it (no imputation of long gaps).
4. Test set has one winter and one monsoon only; seasonal conclusions rest on n = 1 test season each (CV folds add more seasons).
5. Hour-label convention (period start vs end) **unverified**; at most a 1 h shift, negligible for 24–72 h horizons but stated.
