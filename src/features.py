"""Leakage-safe features and direct multi-horizon targets.

Row = forecast origin t (hourly). For horizon h (24/48/72):
  target   y = pm25_obs(t + h)                (observed only, never interpolated)
  set A    PM2.5 history at <= t (lags, rolling stats) + calendar of t
  set B    A + ERA5 weather at <= t (values, lags, 24 h aggregates)
  set C    B + JMA GSM archived forecasts for valid times in (t + h - 24, t + h], taken from
           `<var>_previous_day{K}` with K = h/24 + 1  ->  run initialised at valid_time - 24K <= t - 24.

All past-looking operations use shift(k >= 0) / rolling windows ending at t. Forecast features use
shift(-offset) ONLY on archived-forecast columns, with offsets <= h (checked in tests/test_leakage.py).

Usage: python run.py features   (writes data/interim/features_h{h}.parquet)
"""
from pathlib import Path

import numpy as np
import pandas as pd

FC_VARS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m",
           "precipitation", "pressure_msl"]


def fc_day(h: int) -> int:
    """Previous-runs day K used for horizon h (lead >= h + 24 h)."""
    assert h % 24 == 0
    return h // 24 + 1


def _roll(s, w, how, min_frac):
    r = s.rolling(w, min_periods=max(1, int(np.ceil(w * min_frac))))
    return getattr(r, how)()


def _uv(ws, wd_deg):
    rad = np.deg2rad(wd_deg)
    return -ws * np.sin(rad), -ws * np.cos(rad)


def pm25_features(pm25: pd.Series, fcfg: dict) -> pd.DataFrame:
    f = {}
    for k in fcfg["pm25_lags_h"]:
        f[f"pm_lag{k}"] = pm25.shift(k)
    mf = fcfg["roll_min_frac"]
    for w in fcfg["pm25_roll_mean_h"]:
        f[f"pm_mean{w}"] = _roll(pm25, w, "mean", mf)
    f["pm_max24"] = _roll(pm25, 24, "max", mf)
    f["pm_min24"] = _roll(pm25, 24, "min", mf)
    f["pm_std24"] = _roll(pm25, 24, "std", mf)
    f["pm_diff24"] = pm25 - pm25.shift(24)
    f["pm_nobs24"] = pm25.notna().astype(float).rolling(24, min_periods=1).sum()
    return pd.DataFrame(f, index=pm25.index)


def calendar_features(idx: pd.DatetimeIndex) -> pd.DataFrame:
    two_pi = 2 * np.pi
    doy = idx.day_of_year.to_numpy()
    return pd.DataFrame({
        "hour_sin": np.sin(two_pi * idx.hour / 24), "hour_cos": np.cos(two_pi * idx.hour / 24),
        "dow_sin": np.sin(two_pi * idx.day_of_week / 7), "dow_cos": np.cos(two_pi * idx.day_of_week / 7),
        "doy_sin": np.sin(two_pi * doy / 365.25), "doy_cos": np.cos(two_pi * doy / 365.25),
    }, index=idx)


def era5_features(w: pd.DataFrame, fcfg: dict) -> pd.DataFrame:
    w = w[fcfg["era5_vars"]].copy()
    w["u10"], w["v10"] = _uv(w["wind_speed_10m"], w["wind_direction_10m"])
    w = w.drop(columns=["wind_direction_10m"])
    f = {f"w_{c}": w[c] for c in w.columns}
    for k in fcfg["era5_lags_h"]:
        for c in ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "u10", "v10"]:
            f[f"w_{c}_lag{k}"] = w[c].shift(k)
    f["w_ws_mean24"] = w["wind_speed_10m"].rolling(24, min_periods=18).mean()
    f["w_t_mean24"] = w["temperature_2m"].rolling(24, min_periods=18).mean()
    f["w_precip_sum24"] = w["precipitation"].rolling(24, min_periods=18).sum()
    f["w_precip_sum72"] = w["precipitation"].rolling(72, min_periods=54).sum()
    f["w_dpress24"] = w["pressure_msl"] - w["pressure_msl"].shift(24)
    f["w_t_range24"] = (w["temperature_2m"].rolling(24, min_periods=18).max()
                        - w["temperature_2m"].rolling(24, min_periods=18).min())
    return pd.DataFrame(f, index=w.index)


def forecast_spec(h: int):
    """(feature_name, column, how, offset_start, offset_end): aggregate `how` of column over valid times
    t+offset_start .. t+offset_end (inclusive). All offsets <= h. Column always uses day K = fc_day(h)."""
    K = fc_day(h)
    col = lambda v: f"{v}_previous_day{K}"
    spec = []
    for v in ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "pressure_msl"]:
        spec.append((f"fc_{v}_at", col(v), "point", h, h))
        spec.append((f"fc_{v}_mean24", col(v), "mean", h - 23, h))
    spec.append(("fc_precip_sum24", col("precipitation"), "sum", h - 23, h))
    spec.append(("fc_ws_min24", col("wind_speed_10m"), "min", h - 23, h))
    spec.append(("fc_t_range24", col("temperature_2m"), "range", h - 23, h))
    spec.append(("fc_u_mean24", "u_fc", "mean", h - 23, h))
    spec.append(("fc_v_mean24", "v_fc", "mean", h - 23, h))
    return spec


def jma_features(fc: pd.DataFrame, h: int, era5_press: pd.Series | None = None) -> pd.DataFrame:
    K = fc_day(h)
    fc = fc.copy()
    fc["u_fc"], fc["v_fc"] = _uv(fc[f"wind_speed_10m_previous_day{K}"], fc[f"wind_direction_10m_previous_day{K}"])
    f = {}
    for name, col, how, a, b in forecast_spec(h):
        s = fc[col]
        if how == "point":
            f[name] = s.shift(-b)
        else:
            w = b - a + 1
            roll = s.rolling(w, min_periods=w)
            agg = (roll.max() - roll.min()) if how == "range" else getattr(roll, how)()
            f[name] = agg.shift(-b)  # window ending at t+b
    out = pd.DataFrame(f, index=fc.index)
    if era5_press is not None:  # forecast pressure tendency vs current analysis (both known at t)
        out["fc_dpress"] = out["fc_pressure_msl_at"] - era5_press.reindex(out.index)
    return out


def build(clean: pd.DataFrame, era5: pd.DataFrame, fc: pd.DataFrame, h: int, fcfg: dict) -> pd.DataFrame:
    idx = clean.index
    A = pd.concat([pm25_features(clean["pm25"], fcfg), calendar_features(idx)], axis=1)
    B = era5_features(era5, fcfg).reindex(idx)
    C = jma_features(fc, h, era5["pressure_msl"]).reindex(idx)
    df = pd.concat([A.add_prefix("A__"), B.add_prefix("B__"), C.add_prefix("C__")], axis=1)
    df["y"] = clean["pm25_obs"].shift(-h)
    return df


def columns_for(df: pd.DataFrame, fset: str):
    keep = {"A": ("A__",), "B": ("A__", "B__"), "C": ("A__", "B__", "C__")}[fset]
    return [c for c in df.columns if c.startswith(keep)]


def main(cfg):
    interim = Path(cfg["paths"]["interim"])
    clean = pd.read_parquet(interim / "pm25_clean.parquet")
    era5 = pd.read_parquet(interim / "weather_era5.parquet")
    fc = pd.read_parquet(interim / "weather_jma_prev.parquet")
    for h in cfg["target"]["horizons_h"]:
        df = build(clean, era5, fc, h, cfg["features"])
        df.to_parquet(interim / f"features_h{h}.parquet")
        n_feat = {s: len(columns_for(df, s)) for s in cfg["features"]["feature_sets"]}
        print(f"h={h}: {len(df)} origins, {int(df['y'].notna().sum())} with observed target, features {n_feat}")
