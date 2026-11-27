"""Demo API tests. Skipped when app/artifacts is missing (run `python run.py export`)."""
from pathlib import Path

import pandas as pd
import pytest

ART = Path("app/artifacts/meta.json")
pytestmark = pytest.mark.skipif(not ART.exists(), reason="run `python run.py export` first")

if ART.exists():
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app)


def test_health_and_info():
    assert client.get("/health").json()["status"] == "ok"
    info = client.get("/info").json()
    assert info["horizons"] == [24, 48, 72]
    assert any("not a live forecast" in c for c in info["caveats"])


def test_predict_matches_locked_test_run():
    """The served model reproduces the predictions of the single hold-out run."""
    preds = Path("experiments/final/test_predictions.parquet")
    if not preds.exists():
        pytest.skip("no final predictions locally")
    p = pd.read_parquet(preds)
    for h in (24, 48, 72):
        row = p[p["horizon"] == h].iloc[100]
        r = client.post("/predict", json={"origin": row.name.isoformat(), "horizon": h})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["period"] == "hold-out test (out-of-sample)"
        assert body["pm25_forecast"] == pytest.approx(row["lgbm_C"], abs=0.06)
        assert body["persistence"] == pytest.approx(row["persistence"], abs=0.06)
        assert body["observed_at_target"] == pytest.approx(row["y"], abs=0.06)
        assert body["interval_80"]["lower"] <= body["interval_80"]["upper"]


@pytest.mark.parametrize("payload,code", [
    ({"origin": "2025-01-10T08:00:00+05:00", "horizon": 36}, 422),   # unsupported horizon
    ({"origin": "2025-01-10T08:30:00+05:00", "horizon": 24}, 422),   # not on the hour
    ({"origin": "2030-01-01T00:00:00+05:00", "horizon": 24}, 404),   # outside archive
])
def test_predict_rejects_bad_requests(payload, code):
    assert client.post("/predict", json=payload).status_code == code


def test_naive_origin_is_read_as_pakistan_time():
    a = client.post("/predict", json={"origin": "2025-01-10T08:00:00", "horizon": 24}).json()
    b = client.post("/predict", json={"origin": "2025-01-10T03:00:00Z", "horizon": 24}).json()
    assert a["origin"] == b["origin"] == "2025-01-10T08:00:00+05:00"


WEB = Path("web/dist/index.html")


@pytest.mark.skipif(not WEB.exists(), reason="frontend not built (cd web && npm run build)")
def test_frontend_is_served_without_shadowing_the_api():
    for path in ("/", "/explorer", "/methodology"):
        r = client.get(path)
        assert r.status_code == 200 and "text/html" in r.headers["content-type"]
    assert client.get("/health").json()["status"] == "ok"          # API routes keep priority
    assert client.get("/openapi.json").json()["info"]["title"]
    assert client.get("/data/summary.json").json()["station"]["openaq_location_id"] == 8664
    r = client.get("/..%2F..%2Fapp%2Fmain.py")                       # no path traversal: falls back to index.html
    assert "text/html" in r.headers["content-type"] and "FastAPI" not in r.text
