"""Verify one Forecast Explorer screen against independent sources (read-only).

  python -m src.verify 2025-01-12 8          (date, hour in Pakistan time)

Sources, from most to least independent of the website:
  1. RAW sensor files downloaded from OpenAQ (data/raw), parsed directly here, not via the pipeline
  2. LOCKED hold-out predictions written by the single final run (experiments/final/test_predictions.parquet)
  3. The running API (POST /predict), if it is up
"""
import gzip
import json
import sys
from pathlib import Path

import pandas as pd
import requests

TZ = "Asia/Karachi"


def raw_value(ts: pd.Timestamp):
    f = Path(f"data/raw/openaq_s3/location-8664/location-8664-{ts:%Y%m%d}.csv.gz")
    if not f.exists():
        return None, f"no raw file {f.name}"
    with gzip.open(f, "rt", encoding="latin-1") as fh:
        for line in fh:
            if f'"{ts.isoformat()}"' in line:
                v = float(line.rsplit(",", 1)[1].strip().strip('"'))
                return v, "(-999 = sensor missing code)" if v == -999 else ""
    return None, "hour not in raw file"


def main(date: str, hour: int, port: int = 8000):
    t = pd.Timestamp(f"{date} {hour:02d}:00", tz=TZ)
    print(f"Forecast time {t}\n")
    print("1) RAW OpenAQ sensor files (data/raw)")
    for h in (0, 24, 48, 72):
        v, note = raw_value(t + pd.Timedelta(hours=h))
        print(f"   {'forecast time' if h == 0 else f'+{h} h target':<14} {t + pd.Timedelta(hours=h):%d %b %Y %H:%M}  PM2.5 = {v}  {note}")

    print("\n2) LOCKED hold-out predictions (experiments/final/test_predictions.parquet)")
    p = pd.read_parquet("experiments/final/test_predictions.parquet")
    Q = json.loads(Path("experiments/conformal.json").read_text())
    rows = p[p.index == t]
    if rows.empty:
        print("   origin not in the hold-out test window (1 Jul 2024 - 18 Feb 2025) or no observation there")
    for _, r in rows.sort_values("horizon").iterrows():
        q = Q[f"h{int(r.horizon)}"]["Q_for_test"]
        print(f"   +{int(r.horizon)} h  observed {r.y:.0f} | persistence {r.persistence:.0f} | ridge_C {r.ridge_C:.0f} | "
              f"lgbm_A {r.lgbm_A:.0f} | lgbm_C {r.lgbm_C:.0f} | 80% range {max(0, r.q10 - q):.0f}-{r.q90 + q:.0f}")

    print(f"\n3) API (http://127.0.0.1:{port}/predict)")
    for h in (24, 48, 72):
        try:
            r = requests.post(f"http://127.0.0.1:{port}/predict", json={"origin": t.isoformat(), "horizon": h}, timeout=10)
            d = r.json()
            if r.ok:
                print(f"   +{h} h  forecast {d['pm25_forecast']:.0f} | range {d['interval_80']['lower']:.0f}-{d['interval_80']['upper']:.0f} | "
                      f"persistence {d['persistence']:.0f} | observed {d['observed_at_target']} | {d['period']}")
            else:
                print(f"   +{h} h  {r.status_code}: {d.get('detail')}")
        except requests.RequestException:
            print("   API not running (start: python -m uvicorn app.main:app --port 8000)")
            break


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit("usage: python -m src.verify YYYY-MM-DD HOUR [PORT]")
    main(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 8000)
