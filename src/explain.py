"""SHAP explanations of LightGBM-C with a fold-stability check (CV folds only; the test set is not used).

SHAP values come from LightGBM's built-in TreeSHAP (`predict(..., pred_contrib=True)`), i.e. the same
algorithm as shap.TreeExplainer, without an extra dependency.
Per horizon and fold: refit the selected lgbm_C config on the fold's training rows, explain a seeded sample
of validation rows, and compute
  - mean |SHAP| per feature, and permutation importance (MAE increase) on the same rows
  - rank stability across folds (Spearman, Kendall, top-10 overlap)
  - share of total mean |SHAP| per feature group (PM history, calendar, past weather, forecast weather)
SHAP describes what the model uses, not causes; correlated features (e.g. PM lags and rolling means)
share credit, so group-level shares are more reliable than single-feature ranks.

Writes experiments/shap_importance.csv, shap_stability.csv, shap_groups.csv and figures.
"""
import itertools
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.stats import kendalltau, spearmanr
from sklearn.inspection import permutation_importance

from src.features import columns_for
from src.models import make
from src.splits import cv_folds, eval_mask

N_SAMPLE = 3000


def group_of(col: str) -> str:
    if col.startswith("C__"):
        return "forecast weather"
    if col.startswith("B__"):
        return "past weather"
    if col.startswith("A__pm"):
        return "PM2.5 history"
    return "calendar"


def main(cfg):
    exp, fig = Path(cfg["paths"]["experiments"]), Path(cfg["paths"]["figures"])
    sel = json.loads((exp / "selected_configs.json").read_text())
    rng = np.random.default_rng(cfg["seed"])
    imp_rows, stab_rows, grp_rows, dep = [], [], [], {}
    for h in cfg["target"]["horizons_h"]:
        df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
        cols = columns_for(df, "C")
        ok, y = eval_mask(df).to_numpy(), df["y"].to_numpy()
        params = sel[f"lgbm_C|h{h}"]
        fold_imp = {}
        for fold, tr, va in cv_folds(df.index, h, cfg["splits"]):
            t = tr & ~np.isnan(y)
            vidx = np.flatnonzero(va & ok)
            vidx = np.sort(rng.choice(vidx, size=min(N_SAMPLE, len(vidx)), replace=False))
            m = make(params, cfg["seed"]).fit(df.loc[t, cols], y[t])
            Xv = df.iloc[vidx][cols]
            contrib = m.predict(Xv, pred_contrib=True)[:, :-1]  # last column = expected value
            mabs = np.abs(contrib).mean(axis=0)
            perm = permutation_importance(m, Xv, y[vidx], scoring="neg_mean_absolute_error", n_repeats=3,
                                          random_state=cfg["seed"], n_jobs=1).importances_mean
            fold_imp[fold] = pd.Series(mabs, index=cols)
            for c, a, p in zip(cols, mabs, perm):
                imp_rows.append({"horizon": h, "fold": fold, "feature": c, "group": group_of(c),
                                 "mean_abs_shap": a, "perm_mae_increase": p})
            g = pd.Series(mabs, index=cols).groupby([group_of(c) for c in cols]).sum()
            for k, v in (g / g.sum()).items():
                grp_rows.append({"horizon": h, "fold": fold, "group": k, "share": v})
            stab_rows.append({"horizon": h, "fold": fold, "pair": "shap_vs_perm",
                              "spearman": spearmanr(mabs, perm).statistic, "kendall": kendalltau(mabs, perm).statistic,
                              "top10_overlap": len(set(np.argsort(-mabs)[:10]) & set(np.argsort(-perm)[:10])) / 10})
            if h == 72:
                dep[fold] = (Xv, contrib, cols)
        for a, b in itertools.combinations(sorted(fold_imp), 2):
            ia, ib = fold_imp[a], fold_imp[b]
            stab_rows.append({"horizon": h, "fold": f"{a}-{b}", "pair": "fold_vs_fold",
                              "spearman": spearmanr(ia, ib).statistic, "kendall": kendalltau(ia, ib).statistic,
                              "top10_overlap": len(set(ia.nlargest(10).index) & set(ib.nlargest(10).index)) / 10})
        print(f"h={h} done", flush=True)
    imp, stab, grp = pd.DataFrame(imp_rows), pd.DataFrame(stab_rows), pd.DataFrame(grp_rows)
    imp.to_csv(exp / "shap_importance.csv", index=False)
    stab.to_csv(exp / "shap_stability.csv", index=False)
    grp.to_csv(exp / "shap_groups.csv", index=False)
    _figs(cfg, fig, imp, grp, dep)
    print("Stability (mean [min]):")
    print(stab.groupby(["horizon", "pair"])[["spearman", "kendall", "top10_overlap"]]
          .agg(lambda s: f"{s.mean():.2f} [{s.min():.2f}]").to_string())
    print("Group share of mean|SHAP| (mean +- sd over folds):")
    print(grp.groupby(["horizon", "group"])["share"].agg(lambda s: f"{s.mean():.2f} +- {s.std():.2f}").unstack().to_string())


def _short(c):
    return c.split("__", 1)[1]


def _figs(cfg, fig, imp, grp, dep):
    hs = cfg["target"]["horizons_h"]
    f, axes = plt.subplots(1, len(hs), figsize=(15, 5))
    for ax, h in zip(axes, hs):
        d = imp[imp["horizon"] == h].groupby("feature")["mean_abs_shap"].agg(["mean", "std"]).nlargest(15, "mean")[::-1]
        colors = [{"forecast weather": "#d62728", "past weather": "#ff7f0e", "PM2.5 history": "#1f77b4",
                   "calendar": "#7f7f7f"}[group_of(c)] for c in d.index]
        ax.barh([_short(c) for c in d.index], d["mean"], xerr=d["std"], color=colors, capsize=2)
        ax.set_title(f"h={h}: top-15 mean |SHAP| (± sd over 4 folds)", fontsize=9)
        ax.tick_params(axis="y", labelsize=7)
        ax.set_xlabel("µg/m³")
    f.text(0.5, 0.005, "blue = PM2.5 history, orange = past weather, red = forecast weather, grey = calendar",
           ha="center", fontsize=8)
    f.tight_layout(rect=(0, 0.03, 1, 1)), f.savefig(fig / "shap_top15.png", dpi=130), plt.close(f)

    g = grp.groupby(["horizon", "group"])["share"].agg(["mean", "std"]).reset_index()
    order = ["PM2.5 history", "calendar", "past weather", "forecast weather"]
    f, ax = plt.subplots(figsize=(6.5, 3.6))
    w = 0.2
    for i, k in enumerate(order):
        s = g[g["group"] == k].set_index("horizon").reindex(hs)
        ax.bar(np.arange(len(hs)) + (i - 1.5) * w, s["mean"], w, yerr=s["std"], capsize=3, label=k)
    ax.set_xticks(range(len(hs)), [f"h={h}" for h in hs])
    ax.set_ylabel("share of total mean |SHAP|"), ax.legend(fontsize=8)
    ax.set_title("Feature-group attribution, LightGBM-C (mean ± sd over CV folds)", fontsize=9)
    f.tight_layout(), f.savefig(fig / "shap_group_shares.png", dpi=130), plt.close(f)

    # dependence plots for the top forecast-weather features at h=72 (pooled folds)
    Xs = pd.concat([d[0] for d in dep.values()])
    S = np.vstack([d[1] for d in dep.values()])
    cols = list(dep[next(iter(dep))][2])
    fc = imp[(imp["horizon"] == 72) & (imp["group"] == "forecast weather")].groupby("feature")["mean_abs_shap"].mean().nlargest(3)
    f, axes = plt.subplots(1, 3, figsize=(13, 3.6))
    for ax, c in zip(axes, fc.index):
        j = cols.index(c)
        ax.scatter(Xs[c], S[:, j], s=3, alpha=0.3, color="#d62728")
        ax.axhline(0, color="k", lw=0.6)
        ax.set_xlabel(_short(c)), ax.set_ylabel("SHAP (µg/m³)")
    f.suptitle("h=72: dependence of SHAP on top forecast-weather features (CV validation rows, 4 folds)", fontsize=9)
    f.tight_layout(), f.savefig(fig / "shap_dependence_h72.png", dpi=130), plt.close(f)
