# STATUS (Gate 1, 2026-11-20)

**Done:** Stage 0 scaffold; Stage 1 discovery, download (OpenAQ S3), load, audit. Details: reports/data_audit.md.

**Verdict: GO, single reference station, with conditions.**
- Ground truth: OpenAQ 8664 "US Diplomatic Post: Lahore" (reference grade), 31.5601, 74.3359.
- Span 2019-05-23 → last valid 2025-02-18 (5.8 y). Valid completeness 72.0% = 4.17 usable years.
- 7,879 readings were −999 missing codes (naive completeness 87.8% was wrong). 0 duplicate timestamps.
- Adequate (≥80%) winters: 2019-20, 2020-21, 2023-24, 2024-25. Monsoons: 2019, 2020, 2023, 2024.
- Big outage Mar–Dec 2022 (longest gap 2,867 h); record = two blocks (83.7% and 79.3% complete).
- Faults: one stuck run (67.0 × 120 h, May 2024, excluded); 20 suspect low days (Feb 2020 mean 8 µg/m³; negative-mean days in 2021 and Jan 2024), still in data.
- Proposed test window 2024-07-01 → 2025-02-18: 91.9% complete, ~15% of valid hours, includes winter 2024-25 (97.4%).
- No other reference monitor in Lahore on OpenAQ; State Dept archive site is down (DNS); Zenodo set is model-derived (excluded).

**Limitations to carry into the report:** single point; station stopped Feb 2025 so historical study only (no live forecasting); one test winter; hour-label convention unverified.

**Open questions for owner (answer to unblock Stage 2):**
1. GO (24/48/72 h, as planned) or NARROW (24/48 h only)?
2. Accept test window 2024-07-01 → 2025-02-18?
3. Mark the 20 suspect low days + small negatives (≥ −8) as invalid in Stage 2? (Recommended: yes.)

**Next (Stage 2):** Open-Meteo historical-forecast vs archive check; features.py; splits.py; test_leakage.py.
