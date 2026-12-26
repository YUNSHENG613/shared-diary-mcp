"""Keep the two-file output of the original Spaces build command."""

from __future__ import annotations

import argparse
from pathlib import Path
import subprocess
import sys
import tomllib
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def build(output_dir: Path, *, upgrade: bool = False) -> tuple[Path, Path]:
    command = [sys.executable, str(ROOT / "build_hf.py")]
    if upgrade:
        command.append("--upgrade")
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    mode = "upgrade" if upgrade else "new"
    archive = ROOT / "dist" / f"shared-diary-v{project['project']['version']}-hf-{mode}.zip"
    output_dir.mkdir(parents=True, exist_ok=True)
    with ZipFile(archive) as bundle:
        for name in ("app.py", "requirements.txt"):
            bundle.extract(name, output_dir)
    return output_dir / "app.py", output_dir / "requirements.txt"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", type=Path, default=ROOT / "dist" / "huggingface")
    parser.add_argument("--upgrade", action="store_true", help="Require an existing diary.")
    args = parser.parse_args()
    for path in build(args.output_dir, upgrade=args.upgrade):
        print(path)


if __name__ == "__main__":
    main()
