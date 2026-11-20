"""Export the frozen models and a feature store for the demo API (app/).

Refits exactly what src/final.py evaluated: LightGBM-C (selected config) and the quantile models with the
conformal offset, all on dev origins only (targets before 2024-07-01). No metrics are computed here; the
hold-out evaluation stays the single locked run. Writes app/artifacts/ (gitignored, regenerate with
`python run.py export`).
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

from src.features import columns_for
from src.intervals import QUANTILES
from src.models import make
from src.splits import dev_mask

ART = Path("app/artifacts")


def main(cfg):
    ART.mkdir(parents=True, exist_ok=True)
    exp = Path(cfg["paths"]["experiments"])
    sel = json.loads((exp / "selected_configs.json").read_text())
    conf = json.loads((exp / "conformal.json").read_text())
    meta = {"timezone": cfg["timezone"], "station": "OpenAQ 8664, US Diplomatic Post: Lahore (31.5601, 74.3359)",
            "trained_on": f"origins with target before {cfg['splits']['test_start']}",
            "test_window": [cfg["splits"]["test_start"], cfg["splits"]["test_end"]], "horizons": {}}
    for h in cfg["target"]["horizons_h"]:
        df = pd.read_parquet(Path(cfg["paths"]["interim"]) / f"features_h{h}.parquet")
        y = df["y"].to_numpy()
        tr = dev_mask(df.index, h, cfg["splits"]) & ~np.isnan(y)
        point_cols = columns_for(df, "C")
        q_cols = columns_for(df, conf[f"h{h}"]["fset"])
        m = make(sel[f"lgbm_C|h{h}"], cfg["seed"]).fit(df.loc[tr, point_cols], y[tr])
        m.booster_.save_model(ART / f"h{h}_point.txt")
        for a in QUANTILES:
            make(conf[f"h{h}"]["params"], cfg["seed"], "quantile", a).fit(df.loc[tr, q_cols], y[tr]) \
                .booster_.save_model(ART / f"h{h}_q{int(a * 100)}.txt")
        keep = sorted(set(point_cols) | set(q_cols))
        df[keep + ["y"]].to_parquet(ART / f"features_h{h}.parquet")
        meta["horizons"][str(h)] = {"point_features": point_cols, "quantile_features": q_cols,
                                    "conformal_offset": conf[f"h{h}"]["Q_for_test"],
                                    "point_params": sel[f"lgbm_C|h{h}"]}
        print(f"h={h}: exported point + {len(QUANTILES)} quantile models, {len(df)} origins")
    (ART / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
