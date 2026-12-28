"""Run the bundled read-only inventory for this project."""
from pathlib import Path
import os
import runpy

root = Path(__file__).resolve().parents[1]
os.chdir(root)
runpy.run_path(str(root / "codex/skills/codex-upgrade-check/scripts/inventory.py"),run_name="__main__")
