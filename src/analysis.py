"""Error analysis on out-of-sample CV predictions (selected configs only).

- by season of the target time, for persistence, ridge_C, lgbm_A/B/C
- high-pollution episodes: target >= 90th percentile of that fold's TRAINING targets
- worst days (daily MAE of the best lgbm), monthly bias over time
- figures: ablation skill vs horizon, MAE by season, monthly bias, interval coverage by season

Writes experiments/cv_by_season.csv, cv_episodes.csv, episode_thresholds.csv, worst_days.csv and figures.
"""
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from src import evaluate as E
from src.intervals import best_lgbm, season_of
from src.models import configs
from src.splits import cv_folds

MODELS = ["persistence", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"]


def selected_preds(exp: Path, h: int) -> pd.DataFrame:
    sel = json.loads((exp / "selected_configs.json").read_text())
    b = pd.read_parquet(exp / "preds" / f"cv_h{h}_baselines.parquet")
    l = pd.read_parquet(exp / "preds" / f"cv_h{h}_lgbm.parquet")
    out = b[["fold", "y", "persistence"]].copy()
    for fs in "ABC":
        out[f"ridge_{fs}"] = b[f"ridge_{fs}_a{sel[f'ridge_{fs}|h{h}']['alpha']}"]
        out[f"lgbm_{fs}"] = l[f"lgbm_{fs}_c{configs().index(sel[f'lgbm_{fs}|h{h}'])}"]
    return out


def group_metrics(p: pd.DataFrame, key: str, h: int) -> list:
    rows = []
    for k, g in p.groupby(key):
        pm = E.metrics(g["y"], g["persistence"])
        for m in MODELS:
            r = E.metrics(g["y"], g[m])
            rows.append({"horizon": h, key: k, "model": m, **r, "skill_mae": 1 - r["mae"] / pm["mae"],
                         "y_mean": g["y"].mean()})
    return rows


def main(cfg):
    exp, fig = Path(cfg["paths"]["experiments"]), Path(cfg["paths"]["figures"])
    seas_rows, epi_rows, thr_rows, worst, monthly = [], [], [], [], {}
    for h in cfg["target"]["horizons_h"]:
        p = selected_preds(exp, h)
        p["season"] = season_of(p.index + pd.Timedelta(hours=h), cfg["seasons"])
        # episode thresholds from each fold's training targets
        df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet", columns=["y"])
        thr = {}
        for fold, tr, _ in cv_folds(df.index, h, cfg["splits"]):
            thr[fold] = float(np.nanpercentile(df["y"].to_numpy()[tr], 90))
            thr_rows.append({"horizon": h, "fold": fold, "p90_train_target": thr[fold]})
        p["episode"] = np.where(p["y"].to_numpy() >= p["fold"].map(thr).to_numpy(), "episode", "non_episode")
        seas_rows += group_metrics(p, "season", h)
        epi_rows += group_metrics(p, "episode", h)
        best = f"lgbm_{best_lgbm(exp, h)[0]}"
        d = p.assign(ae=(p[best] - p["y"]).abs(), err=p[best] - p["y"])
        d["date"] = (d.index + pd.Timedelta(hours=h)).date
        daily = d.groupby("date").agg(mae=("ae", "mean"), bias=("err", "mean"), y_mean=("y", "mean"), n=("y", "size"))
        top = daily[daily["n"] >= 12].nlargest(10, "mae").reset_index()
        top.insert(0, "horizon", h)
        worst.append(top)
        tgt = d.index + pd.Timedelta(hours=h)
        monthly[h] = d.groupby([tgt.year, tgt.month])["err"].mean()
    seas, epi = pd.DataFrame(seas_rows), pd.DataFrame(epi_rows)
    seas.to_csv(exp / "cv_by_season.csv", index=False)
    epi.to_csv(exp / "cv_episodes.csv", index=False)
    pd.DataFrame(thr_rows).to_csv(exp / "episode_thresholds.csv", index=False)
    pd.concat(worst).to_csv(exp / "worst_days.csv", index=False)
    _figs(cfg, exp, fig, seas, monthly)
    show = ["persistence", "ridge_C", "lgbm_A", "lgbm_C"]
    for name, t, key in [("season", seas, "season"), ("episode", epi, "episode")]:
        pv = t[t["model"].isin(show)].pivot_table(index=["horizon", key], columns="model", values="mae").round(1)
        print(f"MAE by {name}:\n{pv[show].to_string()}")


def _figs(cfg, exp, fig, seas, monthly):
    s = pd.read_csv(exp / "cv_summary.csv")
    f, ax = plt.subplots(figsize=(6.5, 4))
    for i, m in enumerate(["ridge_A", "ridge_B", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"]):
        g = s[s["model"] == m].sort_values("horizon")
        ax.errorbar(g["horizon"] + (i - 2.5) * 1.2, g["skill_mae_mean"], yerr=g["skill_mae_sd"], marker="o",
                    capsize=3, ls="--" if m.startswith("ridge") else "-", label=m)
    ax.axhline(0, color="k", lw=0.8)
    ax.set_xticks(cfg["target"]["horizons_h"])
    ax.set_xlabel("horizon (h)"), ax.set_ylabel("MAE skill vs persistence (mean ± sd over 4 folds)")
    ax.set_title("Ablation: A = PM history, B = +past weather, C = +forecast weather", fontsize=9)
    ax.legend(fontsize=7, ncol=2)
    f.tight_layout(), f.savefig(fig / "ablation_skill_vs_horizon.png", dpi=130), plt.close(f)

    order = ["winter", "pre_monsoon", "monsoon", "post_monsoon"]
    f, axes = plt.subplots(1, 3, figsize=(12, 3.6), sharey=True)
    for ax, h in zip(axes, cfg["target"]["horizons_h"]):
        g = seas[seas["horizon"] == h].pivot(index="season", columns="model", values="mae").reindex(order)
        g[["persistence", "ridge_C", "lgbm_A", "lgbm_C"]].plot.bar(ax=ax, rot=20, width=0.8)
        ax.set_title(f"h={h}"), ax.set_xlabel(""), ax.set_ylabel("MAE (µg/m³)")
        ax.legend(fontsize=7)
    f.suptitle("Out-of-sample CV MAE by season of target time", fontsize=10)
    f.tight_layout(), f.savefig(fig / "mae_by_season.png", dpi=130), plt.close(f)

    f, ax = plt.subplots(figsize=(10, 3.4))
    for h, ser in monthly.items():
        ser = pd.Series(ser.to_numpy(), index=[pd.Period(f"{y}-{m:02d}", "M") for y, m in ser.index])
        ser = ser.reindex(pd.period_range(ser.index.min(), ser.index.max(), freq="M"))  # NaN breaks the line at gaps
        ax.plot(ser.index.to_timestamp() + pd.Timedelta(days=14), ser.to_numpy(), marker=".", label=f"h={h}")
    ax.axhline(0, color="k", lw=0.8)
    ax.set_ylabel("mean error (pred - obs), µg/m³"), ax.set_title("Monthly bias of best LightGBM (CV)")
    ax.legend()
    f.tight_layout(), f.savefig(fig / "monthly_bias.png", dpi=130), plt.close(f)

    iv = pd.read_csv(exp / "cv_intervals_by_season.csv")
    iv = iv[iv["fold"] >= 2].groupby(["horizon", "kind", "season"])["coverage"].mean().reset_index()
    f, axes = plt.subplots(1, 2, figsize=(10, 3.4), sharey=True)
    for ax, kind in zip(axes, ["raw", "cqr"]):
        g = iv[iv["kind"] == kind].pivot(index="season", columns="horizon", values="coverage").reindex(order)
        g.plot.bar(ax=ax, rot=20)
        ax.axhline(0.8, color="k", ls="--", lw=1)
        ax.set_title(f"80% interval coverage ({kind}), folds 2-4"), ax.set_xlabel("")
    f.tight_layout(), f.savefig(fig / "interval_coverage_by_season.png", dpi=130), plt.close(f)
