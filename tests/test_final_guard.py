"""The hold-out test set must be refused unless configs are frozen (CLAUDE.md rule 8)."""
import pytest

from src import final


def test_final_refuses_when_not_frozen():
    with pytest.raises(SystemExit, match="REFUSED"):
        final.check_guards({"final": {"frozen": False}})


def test_final_refuses_when_hashes_differ(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "configs").mkdir()
    (tmp_path / "experiments").mkdir()
    for f in final.FROZEN_FILES:
        (tmp_path / f).write_text("x")
    (tmp_path / "configs/FROZEN.json").write_text('{"sha256": {"configs/default.yaml": "different"}}')
    with pytest.raises(SystemExit, match="changed after freezing"):
        final.check_guards({"final": {"frozen": True}})
