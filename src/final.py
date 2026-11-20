"""Final hold-out evaluation. Runs exactly once (CLAUDE.md rule 8).

Guards:
  1. configs/default.yaml must have final.frozen: true
  2. configs/FROZEN.json (written by `python -m src.final --freeze`) must match the current hashes of
     the config and the selected model configs -> nothing changed after freezing
  3. experiments/final/RUN_LOCK.json must not exist (it is written, and committed, after the run)

Refits every selected model on all dev origins (targets observed before the test period), then scores
the test origins (2024-07-01 -> 2025-02-18). Episode threshold = 90th percentile of dev targets.
"""
import datetime as dt
import hashlib
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from src import evaluate as E
from src.baselines import naive_preds, ridge
from src.features import columns_for
from src.intervals import fit_quantiles, interval_stats, season_of
from src.models import make
from src.splits import dev_mask, eval_mask, test_mask

FROZEN_FILES = ["configs/default.yaml", "experiments/selected_configs.json", "experiments/conformal.json"]
LOCK = Path("experiments/final/RUN_LOCK.json")


def _hashes():
    return {f: hashlib.sha256(Path(f).read_bytes()).hexdigest() for f in FROZEN_FILES}


def freeze():
    cfg = yaml_load()
    if not cfg["final"]["frozen"]:
        sys.exit("Set final.frozen: true in configs/default.yaml first.")
    Path("configs/FROZEN.json").write_text(json.dumps(
        {"frozen_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"), "sha256": _hashes()}, indent=2))
    print("Frozen:", ", ".join(FROZEN_FILES))


def yaml_load():
    import yaml
    return yaml.safe_load(open("configs/default.yaml", encoding="utf-8"))


def check_guards(cfg):
    if not cfg["final"]["frozen"]:
        sys.exit("REFUSED: final.frozen is false. Freeze configs before touching the test set.")
    fz = Path("configs/FROZEN.json")
    if not fz.exists():
        sys.exit("REFUSED: configs/FROZEN.json missing. Run `python -m src.final --freeze`.")
    if json.loads(fz.read_text())["sha256"] != _hashes():
        sys.exit("REFUSED: configs changed after freezing.")
    if LOCK.exists():
        sys.exit(f"REFUSED: test set already evaluated ({LOCK}). It is evaluated exactly once.")


def main(cfg, dry_run=False):
    """dry_run: exercise the code on a pseudo-test window inside the dev period (fold 4 year), writing to
    experiments/final_dryrun/. Never reads test-period targets; no lock."""
    if dry_run:
        cfg = {**cfg, "splits": {**cfg["splits"], "test_start": cfg["splits"]["cv_val_starts"][-1],
                                 "test_end": cfg["splits"]["test_start"]}}
    else:
        check_guards(cfg)
    exp = Path(cfg["paths"]["experiments"])
    out = exp / ("final_dryrun" if dry_run else "final")
    out.mkdir(parents=True, exist_ok=True)
    sel = json.loads((exp / "selected_configs.json").read_text())
    conf = json.loads((exp / "conformal.json").read_text())
    clean = pd.read_parquet(Path(cfg["paths"]["interim"]) / "pm25_clean.parquet")
    rows, seas_rows, epi_rows, iv_rows, all_preds = [], [], [], [], []
    for h in cfg["target"]["horizons_h"]:
        df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
        y = df["y"].to_numpy()
        tr = dev_mask(df.index, h, cfg["splits"]) & ~np.isnan(y)
        te = test_mask(df.index, h, cfg["splits"]) & eval_mask(df).to_numpy()
        p = pd.DataFrame({"y": y[te]}, index=df.index[te])
        for name, s in naive_preds(df, clean, h).items():
            p[name] = s.to_numpy()[te]
        for fs in "ABC":
            X = df[columns_for(df, fs)]
            p[f"ridge_{fs}"] = ridge(sel[f"ridge_{fs}|h{h}"]["alpha"]).fit(X.to_numpy()[tr], y[tr]).predict(X.to_numpy()[te])
            p[f"lgbm_{fs}"] = make(sel[f"lgbm_{fs}|h{h}"], cfg["seed"]).fit(X[tr], y[tr]).predict(X[te])
        c = conf[f"h{h}"]
        X = df[columns_for(df, c["fset"])]
        q = fit_quantiles(X[tr], y[tr], X[te], c["params"], cfg["seed"])
        p["q10"], p["q50"], p["q90"], Q = q[:, 0], q[:, 1], q[:, 2], c["Q_for_test"]
        p["season"] = season_of(p.index + pd.Timedelta(hours=h), cfg["seasons"])
        thr = float(np.percentile(y[tr], 90))
        p["episode"] = np.where(p["y"] >= thr, "episode", "non_episode")
        models = ["persistence", "mean24", "snaive_weekly"] + [f"{m}_{fs}" for m in ("ridge", "lgbm") for fs in "ABC"]
        pm = E.metrics(p["y"], p["persistence"])
        for m in models:
            r = E.metrics(p["y"], p[m])
            rows.append({"horizon": h, "model": m, **r, "skill_mae": 1 - r["mae"] / pm["mae"],
                         "skill_rmse": 1 - r["rmse"] / pm["rmse"]})
        for key, store in [("season", seas_rows), ("episode", epi_rows)]:
            for k, g in p.groupby(key):
                gp = E.metrics(g["y"], g["persistence"])
                for m in models:
                    r = E.metrics(g["y"], g[m])
                    store.append({"horizon": h, key: k, "model": m, **r, "skill_mae": 1 - r["mae"] / gp["mae"],
                                  "episode_threshold": thr if key == "episode" else np.nan})
        for kind, off in [("raw", 0.0), ("cqr", Q)]:
            for s, g in [("all", p), *p.groupby("season")]:
                iv_rows.append({"horizon": h, "kind": kind, "season": s, "Q": off, "fset": c["fset"],
                                **interval_stats(g["y"].to_numpy(), (g["q10"] - off).to_numpy(), (g["q90"] + off).to_numpy())})
        p.insert(0, "horizon", h)
        all_preds.append(p)
    pd.DataFrame(rows).to_csv(out / "test_metrics.csv", index=False)
    pd.DataFrame(seas_rows).to_csv(out / "test_by_season.csv", index=False)
    pd.DataFrame(epi_rows).to_csv(out / "test_episodes.csv", index=False)
    pd.DataFrame(iv_rows).to_csv(out / "test_intervals.csv", index=False)
    preds = pd.concat(all_preds)
    preds.to_parquet(out / "test_predictions.parquet")
    _plot(preds, conf, out if dry_run else Path(cfg["paths"]["figures"]))
    if dry_run:
        print(f"dry run OK: {len(preds)} pseudo-test rows -> {out}")
        return
    LOCK.write_text(json.dumps({"evaluated_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
                                "frozen": json.loads(Path("configs/FROZEN.json").read_text())}, indent=2))
    t = pd.DataFrame(rows)
    print(t[t["model"].isin(["persistence", "ridge_C", "lgbm_A", "lgbm_B", "lgbm_C"])]
          [["horizon", "model", "n", "mae", "rmse", "bias", "skill_mae"]].round(3).to_string(index=False))
    iv = pd.DataFrame(iv_rows)
    print(iv[iv["season"] == "all"][["horizon", "kind", "coverage", "width"]].round(3).to_string(index=False))


def _plot(preds, conf, fig):
    f, axes = plt.subplots(3, 1, figsize=(12, 8), sharex=True)
    for ax, (h, p) in zip(axes, preds.groupby("horizon")):
        best = f"lgbm_{conf[f'h{h}']['fset']}"
        tgt = p.index + pd.Timedelta(hours=h)
        d = p.set_index(tgt)[["y", "persistence", best, "q10", "q90"]].resample("D").mean()
        Q = conf[f"h{h}"]["Q_for_test"]
        ax.fill_between(d.index, d["q10"] - Q, d["q90"] + Q, color="#9ecae1", alpha=0.6, label="80% interval (CQR), daily mean")
        ax.plot(d.index, d["y"], color="k", lw=1.2, label="observed")
        ax.plot(d.index, d[best], color="#d62728", lw=1, label=best)
        ax.plot(d.index, d["persistence"], color="#999", lw=0.8, ls="--", label="persistence")
        ax.set_ylabel("PM2.5 µg/m³"), ax.set_title(f"Hold-out test, h={h} (daily means of hourly forecasts)", fontsize=9)
    axes[0].legend(fontsize=7, ncol=4)
    f.tight_layout(), f.savefig(fig / "test_timeseries.png", dpi=130), plt.close(f)


if __name__ == "__main__":
    if "--freeze" in sys.argv:
        freeze()
    elif "--dry-run" in sys.argv:
        main(yaml_load(), dry_run=True)
    else:
        sys.exit("Use `python run.py final` (or `python -m src.final --freeze` to freeze configs).")
