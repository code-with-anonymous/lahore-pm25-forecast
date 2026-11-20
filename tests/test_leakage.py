"""Leakage tests (CLAUDE.md rule 2). Synthetic data, so they run without data/raw."""
import numpy as np
import pandas as pd
import pytest
import yaml

from src import features as F
from src import splits as S

CFG = yaml.safe_load(open("configs/default.yaml", encoding="utf-8"))
TZ = "Asia/Karachi"
HORIZONS = CFG["target"]["horizons_h"]


def synth(n_days=40, seed=0):
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2021-01-01", periods=24 * n_days, freq="h", tz=TZ)
    pm = pd.Series(rng.gamma(3, 40, len(idx)), index=idx)
    pm.iloc[100:103] = np.nan  # a short gap
    clean = pd.DataFrame({"pm25_obs": pm, "pm25": pm.interpolate(limit_area="inside"),
                          "interpolated": pm.isna(), "invalid_reason": ""})
    era5 = pd.DataFrame({v: rng.normal(size=len(idx)) for v in CFG["features"]["era5_vars"]}, index=idx)
    era5["wind_direction_10m"] = rng.uniform(0, 360, len(idx))
    fc = pd.DataFrame({f"{v}_previous_day{k}": rng.normal(size=len(idx))
                       for k in range(1, 8) for v in F.FC_VARS}, index=idx)
    for k in range(1, 8):
        fc[f"wind_direction_10m_previous_day{k}"] = rng.uniform(0, 360, len(idx))
    return clean, era5, fc


def feats(df):
    return df.drop(columns=["y"])


@pytest.mark.parametrize("h", HORIZONS)
def test_features_ignore_future_observations(h):
    """Perturbing PM2.5 and ERA5 after T0 must not change any feature at origins <= T0."""
    clean, era5, fc = synth()
    T0 = clean.index[24 * 20]
    base = feats(F.build(clean, era5, fc, h, CFG["features"]))
    c2, e2 = clean.copy(), era5.copy()
    later = c2.index > T0
    c2.loc[later, ["pm25", "pm25_obs"]] = c2.loc[later, ["pm25", "pm25_obs"]] * 7 + 500
    e2.loc[later] = e2.loc[later] * -3 + 99
    pert = feats(F.build(c2, e2, fc, h, CFG["features"]))
    pd.testing.assert_frame_equal(base.loc[:T0], pert.loc[:T0])


@pytest.mark.parametrize("h", HORIZONS)
def test_forecast_features_only_use_runs_initialised_before_origin(h):
    K = F.fc_day(h)
    for name, col, how, a, b in F.forecast_spec(h):
        assert a <= b <= h, f"{name} looks beyond t+h"
        if col not in ("u_fc", "v_fc"):
            assert col.endswith(f"_previous_day{K}"), f"{name} uses wrong run offset: {col}"
        # latest valid time used is t+b, from a run initialised 24K h earlier
        assert b - 24 * K <= -24, f"{name} uses a run initialised after t-24h"
    # behavioural check: changing other lead-time columns, or forecasts beyond t+h, changes nothing at t<=T0
    clean, era5, fc = synth()
    T0 = clean.index[24 * 20]
    base = feats(F.build(clean, era5, fc, h, CFG["features"]))
    fc2 = fc.copy()
    other = [c for c in fc2.columns if not c.endswith(f"_previous_day{K}")]
    fc2[other] = 1e6
    beyond = fc2.index > T0 + pd.Timedelta(hours=h)
    fc2.loc[beyond] = -1e6
    pert = feats(F.build(clean, era5, fc2, h, CFG["features"]))
    pd.testing.assert_frame_equal(base.loc[:T0], pert.loc[:T0])


@pytest.mark.parametrize("h", HORIZONS)
def test_target_is_observed_value_at_t_plus_h(h):
    clean, era5, fc = synth()
    df = F.build(clean, era5, fc, h, CFG["features"])
    expected = clean["pm25_obs"].shift(-h)
    pd.testing.assert_series_equal(df["y"], expected, check_names=False)
    # interpolated hours are never targets
    interp_targets = clean["interpolated"].shift(-h, fill_value=False).astype(bool)
    assert df.loc[interp_targets, "y"].isna().all()


def test_no_target_or_future_info_in_feature_columns():
    clean, era5, fc = synth()
    df = F.build(clean, era5, fc, 24, CFG["features"])
    for s in CFG["features"]["feature_sets"]:
        cols = F.columns_for(df, s)
        assert "y" not in cols
        assert not any("lag-" in c for c in cols)


@pytest.mark.parametrize("h", HORIZONS)
def test_splits_are_chronological_and_disjoint(h):
    idx = pd.date_range("2019-05-23", "2025-03-04", freq="h", tz=TZ)
    sc = CFG["splits"]
    H = pd.Timedelta(hours=h)
    test_start = pd.Timestamp(sc["test_start"], tz=TZ)
    prev_val_end = None
    for i, tr, va in S.cv_folds(idx, h, sc):
        assert tr.any() and va.any()
        assert not (tr & va).any()
        assert idx[tr].max() + H < idx[va].min(), "train target overlaps validation"
        assert (idx[va].min() - idx[tr].max()) >= pd.Timedelta(hours=sc["gap_h"])
        assert (idx[va] + H < test_start).all(), "validation target inside test period"
        if prev_val_end is not None:
            assert idx[va].min() > prev_val_end
        prev_val_end = idx[va].max()
    dev, test = S.dev_mask(idx, h, sc), S.test_mask(idx, h, sc)
    assert not (dev & test).any()
    assert (idx[dev] + H < test_start).all()
    assert idx[test].min() >= test_start
