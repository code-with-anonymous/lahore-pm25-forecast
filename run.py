"""Task runner. Equivalent of `make <target>` for machines without make.

Usage: python run.py <target>
"""
import importlib
import sys

import yaml

TARGETS = {
    # target: list of modules whose main(cfg) runs in order -- modules are added stage by stage
    "download": ["src.download"],
    "audit": ["src.load", "src.audit"],
    "features": ["src.weather", "src.clean", "src.features"],
    "baselines": ["src.baselines"],
    "models": ["src.models"],
    "intervals": ["src.intervals"],
    "analysis": ["src.analysis"],
    "final": ["src.final"],
    "explain": ["src.explain"],
    "export": ["src.export"],
    "webdata": ["src.webdata"],
    "report": ["src.report"],
}
ALL = ["download", "audit", "features", "baselines", "models", "intervals", "analysis"]


def load_config(path="configs/default.yaml"):
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def run(target, cfg):
    for mod_name in TARGETS[target]:
        try:
            mod = importlib.import_module(mod_name)
        except ModuleNotFoundError as e:
            if e.name == mod_name:
                sys.exit(f"[{target}] not implemented yet ({mod_name} missing).")
            raise
        print(f"[{target}] {mod_name}")
        mod.main(cfg)


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in [*TARGETS, "all"]:
        sys.exit(f"usage: python run.py <{'|'.join([*TARGETS, 'all'])}>")
    cfg = load_config()
    for t in ALL if sys.argv[1] == "all" else [sys.argv[1]]:
        run(t, cfg)


if __name__ == "__main__":
    main()
