"""Quantile LightGBM prediction intervals (10/50/90 -> nominal 80% interval) + split-conformal (CQR) adjustment.

Model: the feature set with the best mean CV MAE for lgbm at each horizon, with its selected config;
objective switched to quantile.
CQR in CV: for fold k (k >= 2) the conformity scores E = max(q10 - y, y - q90) come from fold k-1's
out-of-sample predictions (model trained before fold k-1). Q = the ceil((n+1)(1-alpha))/n empirical
quantile of E; adjusted interval = [q10 - Q, q90 + Q]. For the final test, Q comes from fold 4 (the last
pre-test validation year). Calibration data never overlaps the data it is evaluated on.

Writes experiments/cv_intervals.csv, experiments/cv_intervals_by_season.csv, experiments/conformal.json,
experiments/preds/cv_h{h}_quantiles.parquet.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

from src.features import columns_for
from src.models import make
from src.splits import cv_folds, eval_mask

QUANTILES = (0.1, 0.5, 0.9)
ALPHA = 0.2  # 1 - nominal coverage


def best_lgbm(exp: Path, h: int):
    s = pd.read_csv(exp / "cv_summary.csv")
    s = s[(s["horizon"] == h) & s["model"].str.startswith("lgbm_")]
    model = s.loc[s["mae_mean"].idxmin(), "model"]
    params = json.loads((exp / "selected_configs.json").read_text())[f"{model}|h{h}"]
    return model.split("_")[1], params


def season_of(idx: pd.DatetimeIndex, seasons: dict) -> np.ndarray:
    m2s = {m: k for k, ms in seasons.items() for m in ms}
    return np.array([m2s[m] for m in idx.month])


def fit_quantiles(X_tr, y_tr, X_te, params, seed):
    q = np.column_stack([make(params, seed, "quantile", a).fit(X_tr, y_tr).predict(X_te) for a in QUANTILES])
    return np.sort(q, axis=1)  # remove quantile crossing


def cqr_offset(lo, hi, y, alpha=ALPHA):
    e = np.maximum(lo - y, y - hi)
    n = len(e)
    level = min(1.0, np.ceil((n + 1) * (1 - alpha)) / n)
    return float(np.quantile(e, level, method="higher"))


def interval_stats(y, lo, hi):
    return {"n": len(y), "coverage": float(np.mean((y >= lo) & (y <= hi))), "width": float(np.mean(hi - lo)),
            "below": float(np.mean(y < lo)), "above": float(np.mean(y > hi))}


def main(cfg):
    exp = Path(cfg["paths"]["experiments"])
    rows, srows, conf = [], [], {}
    for h in cfg["target"]["horizons_h"]:
        fset, params = best_lgbm(exp, h)
        df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
        ok, y = eval_mask(df).to_numpy(), df["y"].to_numpy()
        X = df[columns_for(df, fset)]
        preds, prev = [], None
        for fold, tr, va in cv_folds(df.index, h, cfg["splits"]):
            v, t = va & ok, tr & ~np.isnan(y)
            q = fit_quantiles(X[t], y[t], X[v], params, cfg["seed"])
            p = pd.DataFrame({"fold": fold, "y": y[v], "q10": q[:, 0], "q50": q[:, 1], "q90": q[:, 2]},
                             index=df.index[v])
            Q = cqr_offset(prev["q10"].to_numpy(), prev["q90"].to_numpy(), prev["y"].to_numpy()) if prev is not None else np.nan
            p["Q"] = Q
            p["season"] = season_of(p.index + pd.Timedelta(hours=h), cfg["seasons"])  # season of target time
            preds.append(p)
            prev = p
            for kind, lo, hi in [("raw", p["q10"], p["q90"]), ("cqr", p["q10"] - Q, p["q90"] + Q)]:
                if kind == "cqr" and np.isnan(Q):
                    continue
                rows.append({"horizon": h, "fset": fset, "fold": fold, "kind": kind, "Q": Q,
                             **interval_stats(p["y"].to_numpy(), lo.to_numpy(), hi.to_numpy())})
                for s, g in p.groupby("season"):
                    l2 = g["q10"] - (Q if kind == "cqr" else 0)
                    h2 = g["q90"] + (Q if kind == "cqr" else 0)
                    srows.append({"horizon": h, "fold": fold, "kind": kind, "season": s,
                                  **interval_stats(g["y"].to_numpy(), l2.to_numpy(), h2.to_numpy())})
        allp = pd.concat(preds)
        allp.to_parquet(exp / "preds" / f"cv_h{h}_quantiles.parquet")
        conf[f"h{h}"] = {"fset": fset, "params": params,
                         "Q_for_test": cqr_offset(prev["q10"].to_numpy(), prev["q90"].to_numpy(), prev["y"].to_numpy())}
        print(f"h={h} ({fset}) done", flush=True)
    res = pd.DataFrame(rows)
    res.to_csv(exp / "cv_intervals.csv", index=False)
    pd.DataFrame(srows).to_csv(exp / "cv_intervals_by_season.csv", index=False)
    (exp / "conformal.json").write_text(json.dumps(conf, indent=2), encoding="utf-8")
    cmp = res[res["fold"] >= 2].groupby(["horizon", "kind"])[["coverage", "width"]].agg(["mean", "std"]).round(3)
    print("Nominal 80% interval, folds 2-4 (fold 1 has no previous fold for CQR):")
    print(cmp.to_string())
