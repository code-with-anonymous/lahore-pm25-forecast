"""Chronological splits (origins = forecast issue times t).

Test:  test_start <= t  and  t + h <= test_end.
Dev:   t + h < test_start - ... i.e. every dev target is observed before the test period starts.
CV:    expanding window. Fold i validates on origins in [val_start_i, val_end_i) with t + h < val_end_i,
       and trains on origins t <= val_start_i - gap_h - 1h (gap_h >= max horizon, so train targets
       t + h < val_start_i).
"""
import pandas as pd

TZ = "Asia/Karachi"


def _ts(x):
    return pd.Timestamp(x, tz=TZ)


def eval_mask(df: pd.DataFrame) -> pd.Series:
    """Rows usable for fitting/evaluation: observed target and observed PM2.5 at t (so persistence exists)."""
    return df["y"].notna() & df["A__pm_lag0"].notna()


def cv_folds(idx: pd.DatetimeIndex, h: int, scfg: dict):
    """Yield (fold_no, train_mask, val_mask) as boolean numpy arrays over idx."""
    assert scfg["gap_h"] >= h, "gap must be >= horizon"
    test_start = _ts(scfg["test_start"])
    starts = [_ts(s) for s in scfg["cv_val_starts"]]
    ends = starts[1:] + [test_start]
    gap = pd.Timedelta(hours=scfg["gap_h"])
    H = pd.Timedelta(hours=h)
    for i, (vs, ve) in enumerate(zip(starts, ends), 1):
        train = idx <= vs - gap - pd.Timedelta(hours=1)
        val = (idx >= vs) & (idx + H < ve)
        yield i, train, val


def dev_mask(idx: pd.DatetimeIndex, h: int, scfg: dict):
    """All pre-test origins whose target is observed before the test period (for the final fit)."""
    test_start = _ts(scfg["test_start"])
    return idx + pd.Timedelta(hours=h) < test_start


def test_mask(idx: pd.DatetimeIndex, h: int, scfg: dict):
    return (idx >= _ts(scfg["test_start"])) & (idx + pd.Timedelta(hours=h) <= _ts(scfg["test_end"]))
