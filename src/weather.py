"""Fetch Open-Meteo weather at the station (raw JSON -> data/raw/open_meteo, parsed -> data/interim).

Two products (see reports/decisions.md D-9, D-10):
  era5     Historical Weather API, ERA5 reanalysis. Used ONLY for times <= forecast origin t.
  jma_prev Previous Runs API, JMA GSM, fields `<var>_previous_dayK` = value predicted 24*K hours before
           valid time. For horizon h we use K = h/24 + 1, so every forecast value used was initialised
           >= 24 h before the origin t (no future information, allows for dissemination delay).

Usage: python -m src.weather
"""
import datetime as dt
import json
from pathlib import Path

import pandas as pd
import requests

LAT, LON = 31.560078, 74.33589
TZ = "Asia/Karachi"
START, END = "2019-05-01", "2025-03-10"

ERA5_VARS = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "wind_speed_10m",
             "wind_direction_10m", "precipitation", "pressure_msl", "boundary_layer_height", "cloud_cover"]
FC_VARS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m",
           "precipitation", "pressure_msl"]
FC_DAYS = [2, 3, 4]  # = h/24 + 1 for h in 24, 48, 72

URLS = {
    "era5": ("https://archive-api.open-meteo.com/v1/archive", {"hourly": ",".join(ERA5_VARS), "models": "era5"}),
    "jma_prev": ("https://previous-runs-api.open-meteo.com/v1/forecast",
                 {"hourly": ",".join(f"{v}_previous_day{k}" for k in FC_DAYS for v in FC_VARS), "models": "jma_gsm"}),
}


def year_chunks(start, end):
    s, e = pd.Timestamp(start), pd.Timestamp(end)
    while s <= e:
        ce = min(pd.Timestamp(year=s.year, month=12, day=31), e)
        yield s.date().isoformat(), ce.date().isoformat()
        s = ce + pd.Timedelta(days=1)


def fetch(product, raw_root="data/raw"):
    url, extra = URLS[product]
    out = Path(raw_root) / "open_meteo" / product
    out.mkdir(parents=True, exist_ok=True)
    for s, e in year_chunks(START, END):
        dest = out / f"{s}_{e}.json"
        if dest.exists():
            continue
        params = {"latitude": LAT, "longitude": LON, "start_date": s, "end_date": e, "timezone": TZ, **extra}
        r = requests.get(url, params=params, timeout=180)
        r.raise_for_status()
        dest.write_text(r.text, encoding="utf-8")
    (out / "_SOURCE.json").write_text(json.dumps({
        "source": f"Open-Meteo {product}", "url": url, "params": {**extra, "latitude": LAT, "longitude": LON, "timezone": TZ},
        "range": [START, END], "downloaded_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
        "licence": "Open-Meteo: CC BY 4.0 (https://open-meteo.com/en/licence)",
    }, indent=2), encoding="utf-8")
    return out


def parse(product, raw_root="data/raw"):
    frames = []
    for f in sorted((Path(raw_root) / "open_meteo" / product).glob("20*.json")):
        h = json.loads(f.read_text(encoding="utf-8"))["hourly"]
        df = pd.DataFrame(h)
        df["time"] = pd.to_datetime(df["time"]).dt.tz_localize(TZ)
        frames.append(df.set_index("time"))
    df = pd.concat(frames).sort_index()
    df = df[~df.index.duplicated()]
    df.index.name = "ts"
    return df.astype(float)


def main(cfg=None):
    interim = Path("data/interim")
    for p in URLS:
        fetch(p)
        df = parse(p)
        df.to_parquet(interim / f"weather_{p}.parquet")
        nn = df.notna().mean()
        print(f"{p}: {len(df)} h {df.index.min().date()}->{df.index.max().date()}, "
              f"cols {df.shape[1]}, min non-null {nn.min():.1%} ({nn.idxmin()})")


if __name__ == "__main__":
    main()
