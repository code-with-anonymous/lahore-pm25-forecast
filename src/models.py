"""LightGBM median (L1) regression per horizon and feature set, modest grid tuned on CV folds only.

Writes experiments/cv_lgbm_all_configs.csv, experiments/cv_models.csv (selected configs),
experiments/selected_configs.json and experiments/preds/cv_h{h}_lgbm.parquet.
Caveat: configs are selected on the same validation folds they are scored on, so CV numbers for tuned
models are slightly optimistic; the hold-out test set is the unbiased check.
"""
import itertools
import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from src import evaluate as E
from src.baselines import select_best
from src.features import columns_for
from src.splits import cv_folds, eval_mask

GRID = {"num_leaves": [15, 63], "min_child_samples": [50, 200], "n_estimators": [300, 800]}
# Round 2 (D-18): round-1 optimum sat at the most-regularised corner, so the grid was extended once in that direction.
GRID2 = {"num_leaves": [7, 15], "min_child_samples": [200, 500], "n_estimators": [150, 300]}
FIXED = {"learning_rate": 0.03, "subsample": 0.8, "subsample_freq": 1, "colsample_bytree": 0.8,
         "reg_lambda": 1.0, "verbose": -1, "deterministic": True, "force_row_wise": True}


def configs():
    out = []
    for g in (GRID, GRID2):
        for v in itertools.product(*g.values()):
            c = dict(zip(g, v))
            if c not in out:
                out.append(c)
    return out


def make(cfg_params, seed, objective="l1", alpha=None):
    kw = {**FIXED, **cfg_params, "random_state": seed, "objective": objective}
    if alpha is not None:
        kw["alpha"] = alpha
    return lgb.LGBMRegressor(**kw)


def run_horizon(h, cfg):
    df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
    ok = eval_mask(df).to_numpy()
    y = df["y"].to_numpy()
    rows, preds = [], []
    for fold, tr, va in cv_folds(df.index, h, cfg["splits"]):
        v, t = va & ok, tr & ~np.isnan(y)
        p = pd.DataFrame({"fold": fold, "y": y[v]}, index=df.index[v])
        for fset in cfg["features"]["feature_sets"]:
            cols = columns_for(df, fset)
            X = df[cols]
            for i, c in enumerate(configs()):
                m = make(c, cfg["seed"]).fit(X[t], y[t])
                yhat = m.predict(X[v])
                rows.append({"horizon": h, "fold": fold, "model": f"lgbm_{fset}", "config": json.dumps(c),
                             **E.metrics(y[v], yhat)})
                p[f"lgbm_{fset}_c{i}"] = yhat
        preds.append(p)
        print(f"  h={h} fold {fold} done", flush=True)
    return pd.DataFrame(rows), pd.concat(preds)


def main(cfg):
    exp = Path(cfg["paths"]["experiments"])
    (exp / "preds").mkdir(parents=True, exist_ok=True)
    allres = []
    for h in cfg["target"]["horizons_h"]:
        res, preds = run_horizon(h, cfg)
        preds.to_parquet(exp / "preds" / f"cv_h{h}_lgbm.parquet")
        allres.append(res)
    E.save(pd.concat(allres), "cv_lgbm_all_configs.csv")
    finalise(cfg)


def finalise(cfg):
    """Select configs and build summary tables from saved grid results (no refitting)."""
    exp = Path(cfg["paths"]["experiments"])
    res = pd.read_csv(exp / "cv_lgbm_all_configs.csv")
    best = select_best(res)
    # combine with baselines for skill and a single results table
    base = pd.read_csv(exp / "cv_baselines.csv", keep_default_na=False, na_values=[""])
    base = base[[c for c in base.columns if not c.startswith("skill")]]
    combined = E.with_skill(pd.concat([base, best], ignore_index=True))
    E.save(combined, "cv_models.csv")
    sel = {f"{r.model}|h{r.horizon}": json.loads(r.config) for r in
           combined.drop_duplicates(["horizon", "model"]).itertuples() if isinstance(r.config, str) and r.config}
    (exp / "selected_configs.json").write_text(json.dumps(sel, indent=2), encoding="utf-8")
    summ = E.summarise(combined)
    E.save(summ, "cv_summary.csv")
    print(E.fmt_table(summ, ["persistence", "ridge_A", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"]))
