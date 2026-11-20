"""Task runner. Equivalent of `make <target>` for machines without make.

Usage: python run.py <target>
"""
import importlib
import sys

import yaml

TARGETS = {
    # target: (module, function) -- modules are added stage by stage
    "audit": ("src.audit", "main"),
    "features": ("src.features", "main"),
    "baselines": ("src.baselines", "main"),
    "models": ("src.models", "main"),
    "intervals": ("src.intervals", "main"),
    "analysis": ("src.analysis", "main"),
    "final": ("src.final", "main"),
    "report": ("src.report", "main"),
}
ALL = ["audit", "features", "baselines", "models", "intervals", "analysis"]


def load_config(path="configs/default.yaml"):
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def run(target, cfg):
    mod_name, fn = TARGETS[target]
    try:
        mod = importlib.import_module(mod_name)
    except ModuleNotFoundError as e:
        if e.name == mod_name:
            sys.exit(f"[{target}] not implemented yet ({mod_name} missing).")
        raise
    getattr(mod, fn)(cfg)


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in [*TARGETS, "all"]:
        sys.exit(f"usage: python run.py <{'|'.join([*TARGETS, 'all'])}>")
    cfg = load_config()
    for t in ALL if sys.argv[1] == "all" else [sys.argv[1]]:
        run(t, cfg)


if __name__ == "__main__":
    main()
