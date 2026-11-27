"""Demo API for the frozen Lahore PM2.5 models (archived data only; the monitor stopped in Feb 2025).

Run:  python run.py export   (once, builds app/artifacts)
      uvicorn app.main:app --port 8000      then open http://127.0.0.1:8000/docs
If the web frontend has been built (web/dist), it is served at / as well.
"""
import json
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal

import lightgbm as lgb
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

ART = Path(__file__).parent / "artifacts"
TZ = "Asia/Karachi"
CAVEATS = [
    "Demo on archived data: the monitor stopped reporting on 2025-02-18; this is not a live forecast.",
    "Single site (US Diplomatic Post, central Lahore); not valid for other locations.",
    "Severe smog episodes (above ~290 µg/m³) are underpredicted by 125-170 µg/m³ on average.",
    "The 80% interval covers ~79% of cases on average, but only ~72% in winter at 72 h.",
    "Not for health decisions.",
]

app = FastAPI(title="lahore-pm25-forecast demo", version="1.0",
              description="Frozen 24/48/72 h PM2.5 models from an independent applied ML study. " + " ".join(CAVEATS))


class PredictRequest(BaseModel):
    origin: datetime = Field(..., description="Forecast issue time, on the hour. Naive times are read as Asia/Karachi.",
                             examples=["2025-01-10T08:00:00+05:00"])
    horizon: Literal[24, 48, 72] = Field(..., description="Hours ahead")


class Interval(BaseModel):
    lower: float
    upper: float
    nominal_coverage: float = 0.8


class PredictResponse(BaseModel):
    origin: str
    target_time: str
    horizon: int
    pm25_forecast: float = Field(..., description="LightGBM-C median forecast, µg/m³")
    interval_80: Interval
    persistence: float = Field(..., description="Observed PM2.5 at origin (baseline), µg/m³")
    observed_at_target: float | None = Field(None, description="Observed PM2.5 at target time, if available")
    period: Literal["development (in training data)", "hold-out test (out-of-sample)", "after test window"]
    caveats: list[str]


@lru_cache
def load():
    meta = json.loads((ART / "meta.json").read_text(encoding="utf-8"))
    hz = {}
    for h, m in meta["horizons"].items():
        hz[int(h)] = {
            "point": lgb.Booster(model_file=str(ART / f"h{h}_point.txt")),
            "q": [lgb.Booster(model_file=str(ART / f"h{h}_q{q}.txt")) for q in (10, 50, 90)],
            "X": pd.read_parquet(ART / f"features_h{h}.parquet"),
            **m,
        }
    return meta, hz


@app.get("/health")
def health():
    ok = (ART / "meta.json").exists()
    return {"status": "ok" if ok else "missing artifacts: run `python run.py export`"}


@app.get("/info")
def info():
    meta, hz = load()
    any_h = next(iter(hz.values()))
    obs = any_h["X"]["A__pm_lag0"].dropna().index
    return {**{k: meta[k] for k in ("station", "timezone", "trained_on", "test_window")},
            "horizons": sorted(hz), "origin_range": [str(obs.min()), str(obs.max())],
            "model": "LightGBM (L1) with PM2.5 history, calendar, ERA5 past weather and JMA archived forecasts; "
                     "quantile LightGBM + split-conformal 80% interval",
            "caveats": CAVEATS}


@app.post("/predict", response_model=PredictResponse)
def predict(req: PredictRequest):
    meta, hz = load()
    o = pd.Timestamp(req.origin)
    o = o.tz_localize(TZ) if o.tzinfo is None else o.tz_convert(TZ)
    if o.minute or o.second or o.microsecond:
        raise HTTPException(422, "origin must be on the hour")
    H = hz[req.horizon]
    if o not in H["X"].index:
        rng = (H["X"].index.min(), H["X"].index.max())
        raise HTTPException(404, f"origin outside archived data ({rng[0]} to {rng[1]})")
    row = H["X"].loc[[o]]
    if pd.isna(row["A__pm_lag0"].iloc[0]):
        raise HTTPException(422, "no observed PM2.5 at this origin; forecasts are only served where the model was evaluated")
    point = float(H["point"].predict(row[H["point_features"]])[0])
    q = sorted(float(b.predict(row[H["quantile_features"]])[0]) for b in H["q"])
    Q = H["conformal_offset"]
    test_start, test_end = (pd.Timestamp(d, tz=TZ) for d in meta["test_window"])
    period = ("development (in training data)" if o + pd.Timedelta(hours=req.horizon) < test_start
              else "hold-out test (out-of-sample)" if o >= test_start and o + pd.Timedelta(hours=req.horizon) <= test_end
              else "after test window")
    y = row["y"].iloc[0]
    return PredictResponse(
        origin=o.isoformat(), target_time=(o + pd.Timedelta(hours=req.horizon)).isoformat(), horizon=req.horizon,
        pm25_forecast=round(point, 1),
        interval_80=Interval(lower=round(max(0.0, q[0] - Q), 1), upper=round(q[2] + Q, 1)),
        persistence=round(float(row["A__pm_lag0"].iloc[0]), 1),
        observed_at_target=None if pd.isna(y) else round(float(y), 1),
        period=period, caveats=CAVEATS)


# ---- Web frontend (optional): serve web/dist at "/" with client-side routing fallback. ----
# Registered last, so /health, /info, /predict, /docs and /openapi.json keep priority.
WEB = (Path(__file__).parent.parent / "web" / "dist").resolve()
if (WEB / "index.html").exists():

    @app.get("/{full_path:path}", include_in_schema=False)
    def frontend(full_path: str):
        f = (WEB / full_path).resolve()
        if full_path and f.is_file() and f.is_relative_to(WEB):  # static asset, no path traversal
            return FileResponse(f)
        return FileResponse(WEB / "index.html")
