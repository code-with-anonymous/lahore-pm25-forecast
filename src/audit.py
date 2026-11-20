"""Data-quality audit per station. Reads data/interim, writes tables to reports/audit/ and plots to
reports/figures/. Flags only; nothing is deleted or imputed here.

Usage: python run.py audit
"""
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

GAP_BINS = [(1, 1), (2, 3), (4, 24), (25, 168), (169, 10**9)]
GAP_LABELS = ["1h", "2-3h", "4-24h", "1-7d", ">7d"]


def run_lengths(mask: pd.Series) -> pd.DataFrame:
    """Runs of True in a boolean series -> DataFrame(start, end, length)."""
    m = mask.to_numpy()
    if not m.any():
        return pd.DataFrame(columns=["start", "end", "length"])
    d = np.diff(np.concatenate([[0], m.astype(int), [0]]))
    starts, ends = np.where(d == 1)[0], np.where(d == -1)[0]
    idx = mask.index
    return pd.DataFrame({"start": idx[starts], "end": idx[ends - 1], "length": ends - starts})


def flatline_runs(s: pd.Series, min_len: int) -> pd.DataFrame:
    """Runs of identical consecutive non-null values of length >= min_len."""
    v = s.dropna()
    # a run breaks on a value change OR on a time gap (non-consecutive hours)
    grp = ((v != v.shift()) | (v.index.to_series().diff() != pd.Timedelta("1h"))).cumsum()
    runs = v.groupby(grp).agg(["first", "size"]).rename(columns={"first": "value", "size": "length"})
    runs["start"] = v.index.to_series().groupby(grp).first().to_numpy()
    return runs[runs["length"] >= min_len].reset_index(drop=True)


def season_label(ts: pd.DatetimeIndex, seasons: dict) -> pd.Series:
    month_to = {m: k for k, ms in seasons.items() for m in ms}
    lab = pd.Series([month_to[m] for m in ts.month], index=ts)
    # winter spanning Nov-Feb is labelled by its starting year, e.g. "winter 2019-20"
    yr = np.where((lab == "winter") & (ts.month <= 2), ts.year - 1, ts.year)
    return lab + " " + np.where(lab == "winter", [f"{y}-{str(y + 1)[2:]}" for y in yr], yr.astype(str))


def audit_station(name, hourly, readings, cfg, fig_dir, tab_dir):
    c = cfg["cleaning"]
    s = hourly["pm25"]  # sentinels already excluded by src.load

    # duplicates at reading level
    dup_ts = readings["ts"].duplicated(keep=False)
    dup_exact = readings.duplicated(subset=["ts", "pm25"], keep="first").sum()

    # value checks (flags only), on non-sentinel readings
    n_sentinel = int(readings["is_sentinel"].sum())
    vals = readings.loc[~readings["is_sentinel"], "pm25"]
    neg = int((vals < 0).sum())
    zero = int((vals == 0).sum())
    implaus = int((vals > c["implausible_max_ugm3"]).sum())
    top = readings.loc[~readings["is_sentinel"]].nlargest(10, "pm25")[["ts", "pm25"]]
    top.to_csv(tab_dir / f"{name}_top10_values.csv", index=False)

    flat = flatline_runs(s, c["flatline_min_run_h"])
    flat.to_csv(tab_dir / f"{name}_flatline_runs.csv", index=False)
    stuck = pd.Series(False, index=s.index)
    for _, row in flat[flat["length"] >= c["flatline_invalid_run_h"]].iterrows():
        stuck.loc[row["start"]: row["start"] + pd.Timedelta(hours=int(row["length"]) - 1)] = True
    present = s.notna() & ~stuck  # "valid" hours

    # planned test window (last test_fraction of the span) -- for the go/no-go check only
    sp = cfg["splits"]
    test_start = s.index[int(len(s) * (1 - sp["test_fraction"]))]
    test_present = present[present.index >= test_start]
    test_winter_months = test_present[test_present.index.month.isin(cfg["seasons"]["winter"])]

    # monthly completeness
    monthly = present.groupby([s.index.year, s.index.month]).mean().rename("completeness")
    monthly.index.names = ["year", "month"]
    monthly.to_csv(tab_dir / f"{name}_monthly_completeness.csv")
    ok_months = int((monthly >= c["month_ok_completeness"]).sum())

    # gaps
    gaps = run_lengths(~present)
    gaps.to_csv(tab_dir / f"{name}_gaps.csv", index=False)
    gap_counts = {lab: int(gaps["length"].between(lo, hi).sum()) for (lo, hi), lab in zip(GAP_BINS, GAP_LABELS)}
    gap_hours = {lab: int(gaps.loc[gaps["length"].between(lo, hi), "length"].sum())
                 for (lo, hi), lab in zip(GAP_BINS, GAP_LABELS)}

    # seasonal coverage
    seas = present.groupby(season_label(s.index, cfg["seasons"]).to_numpy()).agg(["mean", "size"])
    seas.columns = ["completeness", "hours_in_span"]
    seas.to_csv(tab_dir / f"{name}_season_coverage.csv")
    full_len = {"winter": 120 * 24, "monsoon": 92 * 24}
    adequate = {}
    for kind in ["winter", "monsoon"]:
        rows = seas[seas.index.str.startswith(kind)]
        # adequate = season fully inside the record span (>=95% of its nominal hours) and >= threshold completeness
        ok = rows[(rows["hours_in_span"] >= 0.95 * full_len[kind]) & (rows["completeness"] >= c["month_ok_completeness"])]
        adequate[kind] = {"n_adequate": len(ok), "adequate": ok.index.tolist(),
                          "all": {k: round(v, 3) for k, v in rows["completeness"].items()}}

    # plots
    _plot_heatmap(s, name, fig_dir)
    _plot_gaps(gaps, name, fig_dir)
    _plot_series(s, name, fig_dir)

    span_h = len(s)
    summary = {
        "station": name,
        "first": str(s.index.min()), "last": str(s.index.max()),
        "span_years": round(span_h / 8766, 2),
        "hours_present": int(present.sum()), "completeness_overall": round(present.mean(), 4),
        "usable_years_equiv": round(present.sum() / 8766, 2),
        "readings": len(readings), "sentinel_minus999": n_sentinel,
        "stuck_hours_excluded": int(stuck.sum()),
        "hours_present_incl_sentinel_rows": int((hourly["n_raw_readings"] > 0).sum()),
        "test_window_start": str(test_start), "test_window_completeness": round(test_present.mean(), 4),
        "test_window_winter_completeness": round(test_winter_months.mean(), 4),
        "dup_timestamps": int(dup_ts.sum()), "dup_exact_rows": int(dup_exact),
        "multi_reading_hours": int((hourly["n_raw_readings"] > 1).sum()),
        "negative": neg, "zero": zero, f"gt_{c['implausible_max_ugm3']}": implaus,
        "pm25_quantiles": {q: round(float(vals.quantile(q)), 1) for q in [0.01, 0.5, 0.9, 0.99]},
        "max": float(vals.max()),
        "flatline_runs_ge_%dh" % c["flatline_min_run_h"]: len(flat),
        "flatline_hours": int(flat["length"].sum()) if len(flat) else 0,
        "months_total": len(monthly), "months_ge_80pct": ok_months,
        "gap_counts": gap_counts, "gap_hours": gap_hours,
        "longest_gap_h": int(gaps["length"].max()) if len(gaps) else 0,
        "longest_gap_start": str(gaps.loc[gaps["length"].idxmax(), "start"]) if len(gaps) else None,
        "seasons": adequate,
    }
    (tab_dir / f"{name}_summary.json").write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")
    return summary


def _plot_heatmap(s, name, fig_dir):
    df = pd.DataFrame({"date": s.index.date, "hour": s.index.hour, "ok": s.notna().astype(float)})
    mat = df.pivot_table(index="hour", columns="date", values="ok", aggfunc="max")
    fig, ax = plt.subplots(figsize=(14, 3.2))
    ax.imshow(mat.to_numpy(), aspect="auto", cmap="Greys", vmin=0, vmax=1, interpolation="nearest")
    cols = pd.to_datetime(mat.columns)
    ticks = [i for i, d in enumerate(cols) if d.day == 1 and d.month in (1, 7)]
    ax.set_xticks(ticks, [cols[i].strftime("%Y-%m") for i in ticks])
    ax.set_yticks([0, 6, 12, 18, 23])
    ax.set_ylabel("hour (PKT)")
    ax.set_title(f"{name}: data availability (black = present)")
    fig.tight_layout()
    fig.savefig(fig_dir / f"{name}_availability_heatmap.png", dpi=120)
    plt.close(fig)


def _plot_gaps(gaps, name, fig_dir):
    fig, ax = plt.subplots(figsize=(6, 3.5))
    if len(gaps):
        bins = np.logspace(0, np.log10(max(gaps["length"].max(), 2)) + 0.1, 30)
        ax.hist(gaps["length"], bins=bins, color="#555")
        ax.set_xscale("log")
    ax.set_xlabel("gap length (hours, log scale)")
    ax.set_ylabel("number of gaps")
    ax.set_title(f"{name}: gap lengths (n={len(gaps)})")
    fig.tight_layout()
    fig.savefig(fig_dir / f"{name}_gap_histogram.png", dpi=120)
    plt.close(fig)


def _plot_series(s, name, fig_dir):
    fig, ax = plt.subplots(figsize=(14, 3.5))
    ax.plot(s.index, s.to_numpy(), lw=0.3, color="#333")
    daily = s.resample("D").mean()
    ax.plot(daily.index, daily.to_numpy(), lw=0.8, color="#c0392b", label="daily mean")
    ax.set_ylabel("PM2.5 (µg/m³)")
    ax.set_title(f"{name}: raw hourly PM2.5 (gaps left blank)")
    ax.legend(loc="upper right")
    fig.tight_layout()
    fig.savefig(fig_dir / f"{name}_raw_series.png", dpi=120)
    plt.close(fig)


def main(cfg):
    interim = Path(cfg["paths"]["interim"])
    fig_dir = Path(cfg["paths"]["figures"])
    tab_dir = Path("reports/audit")
    fig_dir.mkdir(parents=True, exist_ok=True)
    tab_dir.mkdir(parents=True, exist_ok=True)
    stations = sorted(p.name.removesuffix("_hourly.parquet") for p in interim.glob("*_hourly.parquet"))
    if not stations:
        raise SystemExit("No interim data; run `python -m src.load` first.")
    for name in stations:
        hourly = pd.read_parquet(interim / f"{name}_hourly.parquet")
        readings = pd.read_parquet(interim / f"{name}_readings.parquet")
        sm = audit_station(name, hourly, readings, cfg, fig_dir, tab_dir)
        print(f"{name}: {sm['first'][:10]} -> {sm['last'][:10]} | span {sm['span_years']}y | "
              f"complete {sm['completeness_overall']:.1%} | usable {sm['usable_years_equiv']}y")
        print(f"  months>=80%: {sm['months_ge_80pct']}/{sm['months_total']} | longest gap {sm['longest_gap_h']}h "
              f"from {sm['longest_gap_start']} | gaps {sm['gap_counts']}")
        print(f"  test window from {sm['test_window_start'][:10]}: complete {sm['test_window_completeness']:.1%}, "
              f"winter months {sm['test_window_winter_completeness']:.1%} | sentinels {sm['sentinel_minus999']} | "
              f"stuck h {sm['stuck_hours_excluded']}")
        print(f"  dup ts {sm['dup_timestamps']} | neg {sm['negative']} | zero {sm['zero']} | max {sm['max']} | "
              f"flatline runs {sm[[k for k in sm if k.startswith('flatline_runs')][0]]}")
        print(f"  adequate winters {sm['seasons']['winter']['adequate']}")
        print(f"  adequate monsoons {sm['seasons']['monsoon']['adequate']}")
