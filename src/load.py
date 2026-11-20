"""Standardise raw PM2.5 sources to a common hourly format. Never modifies data/raw.

Outputs (data/interim):
  <station>_readings.parquet  every raw reading, ts tz-aware Asia/Karachi, pm25 µg/m³ (no filtering)
  <station>_hourly.parquet    regular hourly index (gaps = NaN rows), pm25 = mean of readings in the hour,
                              n_raw_readings = number of readings in the hour

Hour labelling: the hourly value is labelled with the source timestamp floored to the hour. For OpenAQ
StateAir data the source timestamp convention (period start vs end) is UNVERIFIED; see reports/decisions.md.

Usage: python -m src.load            (all sources registered in SOURCES)
"""
import glob
import sys
from pathlib import Path

import pandas as pd

TZ = "Asia/Karachi"

# Accepted unit spellings (case/encoding variants) -> multiplier to µg/m³
_UGM3 = {"µg/m³", "ug/m3", "μg/m³", "µg/m3", "�g/m�", "Âµg/mÂ³"}
_MGM3 = {"mg/m³", "mg/m3"}


def to_ugm3(values: pd.Series, units: pd.Series) -> pd.Series:
    u = units.astype(str).str.strip()
    out = pd.Series(float("nan"), index=values.index)
    ug, mg = u.isin(_UGM3), u.isin(_MGM3)
    out[ug] = values[ug].astype(float)
    out[mg] = values[mg].astype(float) * 1000.0
    unknown = sorted(set(u[~(ug | mg)]))
    if unknown:
        raise ValueError(f"Unrecognised PM2.5 units: {unknown}")
    return out


MISSING_SENTINELS = (-999.0,)  # StateAir/AirNow missing code: exact value, 7.9k occurrences, nothing else < -10


def standardise(readings: pd.DataFrame) -> pd.DataFrame:
    """readings: columns ts (tz-aware), pm25 (µg/m³), is_sentinel. Returns regular hourly frame.
    Sentinel readings count toward n_raw_readings but not toward the hourly mean."""
    r = readings.copy()
    r["ts"] = r["ts"].dt.tz_convert(TZ)
    r["hour"] = r["ts"].dt.floor("h")
    r["pm25_valid"] = r["pm25"].where(~r["is_sentinel"])
    g = r.groupby("hour")
    hourly = pd.DataFrame({"pm25": g["pm25_valid"].mean(), "n_raw_readings": g.size(),
                           "n_sentinel": g["is_sentinel"].sum()})
    full = pd.date_range(hourly.index.min(), hourly.index.max(), freq="h", tz=TZ)
    hourly = hourly.reindex(full)
    for c in ["n_raw_readings", "n_sentinel"]:
        hourly[c] = hourly[c].fillna(0).astype(int)
    hourly.index.name = "ts"
    return hourly


def read_openaq_s3(location_id: int, raw_root="data/raw") -> pd.DataFrame:
    files = sorted(glob.glob(f"{raw_root}/openaq_s3/location-{location_id}/*.csv.gz"))
    if not files:
        raise FileNotFoundError(f"No raw files for OpenAQ location {location_id}; run src.download first")
    df = pd.concat((pd.read_csv(f, encoding="latin-1") for f in files), ignore_index=True)
    df = df[df["parameter"] == "pm25"]
    ts = pd.to_datetime(df["datetime"], utc=True)  # offsets in file -> exact instants
    pm25 = to_ugm3(df["value"], df["units"]).to_numpy()
    return pd.DataFrame({
        "ts": ts.dt.tz_convert(TZ),
        "pm25": pm25,  # as reported (sentinels kept, flagged)
        "is_sentinel": pd.Series(pm25).isin(MISSING_SENTINELS).to_numpy(),
        "sensor_id": df["sensors_id"].to_numpy(),
    })


# station key -> loader. Add new sources here.
SOURCES = {
    "openaq8664_usdp_lahore": lambda: read_openaq_s3(8664),
}


def main(cfg=None):
    out = Path((cfg or {}).get("paths", {}).get("interim", "data/interim"))
    out.mkdir(parents=True, exist_ok=True)
    for name, loader in SOURCES.items():
        readings = loader().sort_values("ts").reset_index(drop=True)
        hourly = standardise(readings)
        readings.to_parquet(out / f"{name}_readings.parquet")
        hourly.to_parquet(out / f"{name}_hourly.parquet")
        print(f"{name}: {len(readings)} readings, {len(hourly)} hourly slots "
              f"({hourly['pm25'].notna().mean():.1%} non-null), {hourly.index.min()} -> {hourly.index.max()}")


if __name__ == "__main__":
    main()
    sys.exit(0)
