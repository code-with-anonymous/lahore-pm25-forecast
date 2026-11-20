"""Baselines over the CV folds: persistence, 24 h-mean persistence, weekly seasonal-naive, ridge (A/B/C).

Note: for h a multiple of 24, "same hour yesterday" seasonal-naive is identical to persistence
(the latest same-hour value available at t is the value at t), so it is not listed separately.

Writes experiments/cv_baselines.csv and experiments/preds/cv_h{h}_baselines.parquet.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from src import evaluate as E
from src.features import columns_for
from src.splits import cv_folds, eval_mask

RIDGE_ALPHAS = [0.1, 1.0, 10.0, 100.0, 1000.0, 10000.0, 100000.0]  # round 2 added 1e3-1e5: round-1 optimum was at the edge (D-18)


def ridge(alpha):
    # imputer/scaler are fit inside each fold on training rows only (CLAUDE.md rule 3)
    return make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler(), Ridge(alpha=alpha))


def naive_preds(df, clean, h):
    weekly = clean["pm25"].shift(168 - h).reindex(df.index)  # value at t + h - 168 (known at t)
    return {
        "persistence": df["A__pm_lag0"],
        "mean24": df["A__pm_mean24"].fillna(df["A__pm_lag0"]),
        "snaive_weekly": weekly.fillna(df["A__pm_lag0"]),  # fallback documented (D-17)
    }


def run_horizon(h, cfg, clean):
    df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
    ok = eval_mask(df).to_numpy()
    y = df["y"].to_numpy()
    naive = naive_preds(df, clean, h)
    rows, preds = [], []
    for fold, tr, va in cv_folds(df.index, h, cfg["splits"]):
        v = va & ok
        t = tr & ~np.isnan(y)
        p = pd.DataFrame({"fold": fold, "y": y[v]}, index=df.index[v])
        for name, s in naive.items():
            p[name] = s.to_numpy()[v]
            rows.append({"horizon": h, "fold": fold, "model": name, "config": "", **E.metrics(y[v], p[name])})
        for fset in cfg["features"]["feature_sets"]:
            X = df[columns_for(df, fset)].to_numpy()
            for a in RIDGE_ALPHAS:
                m = ridge(a).fit(X[t], y[t])
                yhat = m.predict(X[v])
                rows.append({"horizon": h, "fold": fold, "model": f"ridge_{fset}", "config": json.dumps({"alpha": a}),
                             **E.metrics(y[v], yhat)})
                p[f"ridge_{fset}_a{a}"] = yhat
        preds.append(p)
    return pd.DataFrame(rows), pd.concat(preds)


def select_best(res: pd.DataFrame) -> pd.DataFrame:
    """For tuned models keep, per (horizon, model), the config with the lowest mean CV MAE."""
    mean = res.groupby(["horizon", "model", "config"])["mae"].mean().reset_index()
    best = mean.loc[mean.groupby(["horizon", "model"])["mae"].idxmin(), ["horizon", "model", "config"]]
    return res.merge(best, on=["horizon", "model", "config"])


def main(cfg):
    clean = pd.read_parquet(Path(cfg["paths"]["interim"]) / "pm25_clean.parquet")
    out = Path(cfg["paths"]["experiments"]) / "preds"
    out.mkdir(parents=True, exist_ok=True)
    allres = []
    for h in cfg["target"]["horizons_h"]:
        res, preds = run_horizon(h, cfg, clean)
        preds.to_parquet(out / f"cv_h{h}_baselines.parquet")
        allres.append(res)
    res = pd.concat(allres)
    E.save(res, "cv_baselines_all_configs.csv")
    best = E.with_skill(select_best(res))
    E.save(best, "cv_baselines.csv")
    print(E.fmt_table(E.summarise(best)))
