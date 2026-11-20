"""Shared metrics and result handling."""
from pathlib import Path

import numpy as np
import pandas as pd


def metrics(y, yhat) -> dict:
    y, yhat = np.asarray(y, float), np.asarray(yhat, float)
    e = yhat - y
    ss_res, ss_tot = np.sum(e**2), np.sum((y - y.mean()) ** 2)
    return {"n": len(y), "mae": np.mean(np.abs(e)), "rmse": np.sqrt(np.mean(e**2)), "bias": np.mean(e),
            "r2": 1 - ss_res / ss_tot if ss_tot > 0 else np.nan}


def with_skill(df: pd.DataFrame) -> pd.DataFrame:
    """Add skill vs persistence (same rows) per (horizon, fold)."""
    p = df[df["model"] == "persistence"].set_index(["horizon", "fold"])[["mae", "rmse"]]
    j = df.join(p, on=["horizon", "fold"], rsuffix="_persist")
    j["skill_mae"] = 1 - j["mae"] / j["mae_persist"]
    j["skill_rmse"] = 1 - j["rmse"] / j["rmse_persist"]
    return j.drop(columns=["mae_persist", "rmse_persist"])


def summarise(df: pd.DataFrame) -> pd.DataFrame:
    """Mean and std across folds per (horizon, model)."""
    cols = ["mae", "rmse", "bias", "r2", "skill_mae", "skill_rmse"]
    g = df.groupby(["horizon", "model"])[cols]
    out = g.mean().add_suffix("_mean").join(g.std().add_suffix("_sd"))
    out["n_total"] = df.groupby(["horizon", "model"])["n"].sum()
    return out.reset_index()


def fmt_table(summary: pd.DataFrame, models=None) -> str:
    s = summary if models is None else summary[summary["model"].isin(models)]
    rows = []
    for _, r in s.iterrows():
        rows.append(f"h={r['horizon']:>2} {r['model']:<22} MAE {r['mae_mean']:6.1f}+-{r['mae_sd']:4.1f}  "
                    f"RMSE {r['rmse_mean']:6.1f}+-{r['rmse_sd']:4.1f}  bias {r['bias_mean']:+6.1f}  "
                    f"skillMAE {r['skill_mae_mean']:+.3f}+-{r['skill_mae_sd']:.3f}")
    return "\n".join(rows)


def save(df: pd.DataFrame, name: str, exp_dir="experiments"):
    Path(exp_dir).mkdir(exist_ok=True)
    df.to_csv(Path(exp_dir) / name, index=False)
