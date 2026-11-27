"""Export existing results to JSON for the web frontend (web/public/data). Read-only: it never refits a
model, never evaluates the test set and never changes experiments/.

Committed (aggregates):  summary, metrics, intervals, shap, series_daily, climatology, test_daily
Not committed (hourly, close to raw observations; CLAUDE.md rule 9):  obs_hourly, obs_hourly_test, test_hourly
(obs_hourly_test + test_hourly cover only the hold-out window and ship with the public archive build; D-29)
Usage: python run.py webdata
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path("web/public/data")
TZ = "Asia/Karachi"


def _r(x, d=1):
    """Round, mapping NaN to None for JSON."""
    if x is None or (isinstance(x, float) and np.isnan(x)):
        return None
    return round(float(x), d)


def _arr(s, d=1):
    return [None if pd.isna(v) else round(float(v), d) for v in s]


def _records(df, d=3):
    out = []
    for r in df.to_dict("records"):
        out.append({k: (_r(v, d) if isinstance(v, (float, np.floating)) else (int(v) if isinstance(v, np.integer) else v))
                    for k, v in r.items()})
    return out


def _write(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"  {name}: {(OUT / name).stat().st_size / 1024:.0f} KB")


def main(cfg):
    OUT.mkdir(parents=True, exist_ok=True)
    exp, interim = Path(cfg["paths"]["experiments"]), Path(cfg["paths"]["interim"])
    clean = pd.read_parquet(interim / "pm25_clean.parquet")
    obs = clean["pm25_obs"]

    # ---- summary (audit + cleaning + design) ----
    audit = json.loads(Path("reports/audit/openaq8664_usdp_lahore_summary.json").read_text(encoding="utf-8"))
    lock = json.loads((exp / "final" / "RUN_LOCK.json").read_text())
    epi = pd.read_csv(exp / "final" / "test_episodes.csv")
    monthly_c = pd.read_csv("reports/audit/openaq8664_usdp_lahore_monthly_completeness.csv")
    _write("summary.json", {
        "station": {"name": "US Diplomatic Post: Lahore", "openaq_location_id": 8664, "source": "StateAir (US Dept of State) via OpenAQ",
                    "lat": 31.560078, "lon": 74.33589, "grade": "reference (per OpenAQ)"},
        "span": {"first": audit["first"], "last_file": audit["last"], "last_valid": str(obs.last_valid_index())},
        "audit": {k: audit[k] for k in ["span_years", "readings", "sentinel_minus999", "dup_timestamps", "negative",
                                        "zero", "max", "stuck_hours_excluded", "months_total", "months_ge_80pct",
                                        "gap_counts", "longest_gap_h", "longest_gap_start", "completeness_overall",
                                        "usable_years_equiv"]},
        "naive_completeness": round(float((clean.index.size and pd.read_parquet(interim / "openaq8664_usdp_lahore_hourly.parquet")["n_raw_readings"].gt(0).mean())), 4),
        "cleaning": {"invalid": clean.loc[clean["invalid_reason"] != "", "invalid_reason"].value_counts().to_dict(),
                     "interpolated_hours": int(clean["interpolated"].sum()),
                     "valid_obs_frac": round(float(obs.notna().mean()), 4),
                     "with_interp_frac": round(float(clean["pm25"].notna().mean()), 4),
                     "valid_hours": int(obs.notna().sum())},
        "seasons_adequate": {k: v["adequate"] for k, v in audit["seasons"].items()},
        "monthly_completeness": _records(monthly_c, 3),
        "design": {"horizons": cfg["target"]["horizons_h"], "test_start": cfg["splits"]["test_start"],
                   "test_end": cfg["splits"]["test_end"], "cv_val_starts": cfg["splits"]["cv_val_starts"],
                   "gap_h": cfg["splits"]["gap_h"], "seed": cfg["seed"], "seasons": cfg["seasons"],
                   "max_interp_gap_h": cfg["cleaning"]["max_interp_gap_h"]},
        "test_run_utc": lock["evaluated_utc"],
        "episode_threshold_test": sorted({round(float(x), 1) for x in epi["episode_threshold"].dropna()}),
    })

    # ---- metrics ----
    _write("metrics.json", {
        "cv_summary": _records(pd.read_csv(exp / "cv_summary.csv")),
        "cv_folds": _records(pd.read_csv(exp / "cv_models.csv")[["horizon", "fold", "model", "n", "mae", "rmse", "bias", "skill_mae"]]),
        "test": _records(pd.read_csv(exp / "final" / "test_metrics.csv")),
        "test_by_season": _records(pd.read_csv(exp / "final" / "test_by_season.csv")),
        "test_episodes": _records(pd.read_csv(exp / "final" / "test_episodes.csv")),
        "cv_by_season": _records(pd.read_csv(exp / "cv_by_season.csv")),
        "cv_episodes": _records(pd.read_csv(exp / "cv_episodes.csv")),
        "worst_days": _records(pd.read_csv(exp / "worst_days.csv")),
        "episode_thresholds_cv": _records(pd.read_csv(exp / "episode_thresholds.csv")),
    })

    # ---- intervals ----
    civ = pd.read_csv(exp / "cv_intervals.csv")
    civ = civ[civ["fold"] >= 2].groupby(["horizon", "kind"])[["coverage", "width"]].agg(["mean", "std"])
    civ.columns = [f"{a}_{b}" for a, b in civ.columns]
    cs = pd.read_csv(exp / "cv_intervals_by_season.csv")
    cs = cs[cs["fold"] >= 2].groupby(["horizon", "kind", "season"])[["coverage", "width"]].mean().reset_index()
    conf = json.loads((exp / "conformal.json").read_text())
    _write("intervals.json", {
        "test": _records(pd.read_csv(exp / "final" / "test_intervals.csv")),
        "cv": _records(civ.reset_index()), "cv_by_season": _records(cs),
        "conformal_offset": {h: round(v["Q_for_test"], 2) for h, v in conf.items()},
    })

    # ---- SHAP ----
    imp = pd.read_csv(exp / "shap_importance.csv")
    agg = imp.groupby(["horizon", "feature", "group"]).agg(
        shap_mean=("mean_abs_shap", "mean"), shap_sd=("mean_abs_shap", "std"), perm_mean=("perm_mae_increase", "mean")).reset_index()
    grp = pd.read_csv(exp / "shap_groups.csv").groupby(["horizon", "group"])["share"].agg(["mean", "std"]).reset_index()
    st = pd.read_csv(exp / "shap_stability.csv").groupby(["horizon", "pair"])[["spearman", "kendall", "top10_overlap"]].agg(["mean", "min"])
    st.columns = [f"{a}_{b}" for a, b in st.columns]
    _write("shap.json", {"features": _records(agg, 3), "groups": _records(grp, 3), "stability": _records(st.reset_index(), 3)})

    # ---- daily series (aggregate) ----
    d = obs.resample("D").agg(["mean", "max", "count"])
    _write("series_daily.json", {"start": str(d.index[0].date()), "mean": _arr(d["mean"]), "max": _arr(d["max"]),
                                  "valid_hours": d["count"].astype(int).tolist()})

    # ---- climatology / distribution (aggregate) ----
    m2s = {m: k for k, ms in cfg["seasons"].items() for m in ms}
    v = obs.dropna()
    season = pd.Series([m2s[m] for m in v.index.month], index=v.index)
    qs = [0.1, 0.25, 0.5, 0.75, 0.9]
    seas = [{"season": s, "n": int(len(g)), "mean": _r(g.mean()), **{f"p{int(q * 100)}": _r(g.quantile(q)) for q in qs}}
            for s, g in v.groupby(season)]
    month = [{"month": int(m), "n": int(len(g)), "mean": _r(g.mean()), **{f"p{int(q * 100)}": _r(g.quantile(q)) for q in qs}}
             for m, g in v.groupby(v.index.month)]
    ym = obs.resample("MS").agg(["mean", "count"])
    hours_in_month = ym.index.days_in_month * 24
    bins = np.arange(0, 1000 + 25, 25)
    hist, _ = np.histogram(v.clip(upper=999.9), bins=bins)
    diurnal = [{"hour": int(h), "winter": _r(g[g.index.month.isin(cfg["seasons"]["winter"])].mean()),
                "monsoon": _r(g[g.index.month.isin(cfg["seasons"]["monsoon"])].mean())} for h, g in v.groupby(v.index.hour)]
    _write("climatology.json", {
        "by_season": seas, "by_month": month, "diurnal": diurnal,
        "year_month": [{"ym": i.strftime("%Y-%m"), "mean": _r(r["mean"]), "completeness": round(float(r["count"] / hm), 3)}
                       for (i, r), hm in zip(ym.iterrows(), hours_in_month)],
        "histogram": {"edges": bins.tolist(), "counts": hist.astype(int).tolist(), "n": int(len(v))},
    })

    # ---- test predictions ----
    tp = pd.read_parquet(exp / "final" / "test_predictions.parquet")
    Q = {int(k[1:]): v["Q_for_test"] for k, v in conf.items()}
    tp["lo"] = (tp["q10"] - tp["horizon"].map(Q)).clip(lower=0)
    tp["hi"] = tp["q90"] + tp["horizon"].map(Q)
    cols = ["y", "persistence", "ridge_C", "lgbm_A", "lgbm_C", "lo", "q50", "hi"]
    daily, hourly = {}, {}
    for h, g in tp.groupby("horizon"):
        tgt = g.set_index(g.index + pd.Timedelta(hours=int(h)))[cols].resample("D").mean()
        daily[int(h)] = {"start": str(tgt.index[0].date()), **{c: _arr(tgt[c]) for c in cols}}
        t0 = g.index[0]
        hourly[int(h)] = {"t0": t0.isoformat(), "offset_h": ((g.index - t0) / pd.Timedelta(hours=1)).astype(int).tolist(),
                          **{c: _arr(g[c]) for c in cols}}
    _write("test_daily.json", daily)
    _write("test_hourly.json", hourly)

    # ---- hourly observations ----
    _write("obs_hourly.json", {"t0": obs.index[0].isoformat(), "pm25": _arr(obs)})
    # archive (static, public) build: only the hold-out window plus 7 days of context before it
    cut = obs[obs.index >= pd.Timestamp(cfg["splits"]["test_start"], tz=TZ) - pd.Timedelta(days=7)]
    _write("obs_hourly_test.json", {"t0": cut.index[0].isoformat(), "pm25": _arr(cut)})
