"""Clean the standardised hourly PM2.5 series (rules from configs/default.yaml `cleaning`).

Output data/interim/pm25_clean.parquet:
  pm25_obs      valid observations only (NaN where missing/invalid). Used for TARGETS and evaluation.
  pm25          pm25_obs with gaps <= max_interp_gap_h linearly interpolated. Used for FEATURES only.
  interpolated  True where pm25 was filled.
  invalid_reason  why an observed value was invalidated ('' if not).
"""
from pathlib import Path

import numpy as np
import pandas as pd

from src.audit import flatline_runs, run_lengths

STATION = "openaq8664_usdp_lahore"


def clean(hourly: pd.DataFrame, c: dict) -> pd.DataFrame:
    s = hourly["pm25"].copy()
    reason = pd.Series("", index=s.index, dtype=object)

    flat = flatline_runs(s, c["flatline_invalid_run_h"])
    for _, r in flat.iterrows():
        reason.loc[r["start"]: r["start"] + pd.Timedelta(hours=int(r["length"]) - 1)] = "stuck"
    if c.get("invalid_negative"):
        reason[(s < 0) & (reason == "")] = "negative"
    d = s.resample("D").agg(["mean", "count"])
    bad_days = d.index[(d["count"] >= 12) & (d["mean"] < c["invalid_daily_mean_below"])]
    day = s.index.floor("D")
    reason[day.isin(bad_days) & s.notna() & (reason == "")] = "low_day"

    obs = s.where(reason == "")
    # interpolate only short internal gaps
    gaps = run_lengths(obs.isna())
    short = gaps[gaps["length"] <= c["max_interp_gap_h"]]
    filled = obs.interpolate(method="time", limit_area="inside")
    interp = pd.Series(False, index=s.index)
    for _, g in short.iterrows():
        interp.loc[g["start"]: g["end"]] = True
    interp &= filled.notna()
    pm25 = obs.where(~interp, filled)
    return pd.DataFrame({"pm25_obs": obs, "pm25": pm25, "interpolated": interp, "invalid_reason": reason})


def main(cfg):
    interim = Path(cfg["paths"]["interim"])
    hourly = pd.read_parquet(interim / f"{STATION}_hourly.parquet")
    out = clean(hourly, cfg["cleaning"])
    out.to_parquet(interim / "pm25_clean.parquet")
    n = len(out)
    print(f"clean: raw valid {hourly['pm25'].notna().mean():.1%} -> obs valid {out['pm25_obs'].notna().mean():.1%} "
          f"-> with <= {cfg['cleaning']['max_interp_gap_h']}h interp {out['pm25'].notna().mean():.1%} (n={n})")
    print("  invalidated:", out.loc[out["invalid_reason"] != "", "invalid_reason"].value_counts().to_dict(),
          "| interpolated h:", int(out["interpolated"].sum()))
