"""Build the two-file Hugging Face Spaces deployment bundle.

The public Space was originally deployed from a self-extracting ``app.py`` so
mobile updates do not need to recreate the package directory tree by hand.
This script keeps that deployment reproducible from the repository sources.
"""

from __future__ import annotations

import argparse
import base64
import io
import textwrap
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PACKAGE_ROOT = ROOT / "src" / "shared_diary"


APP_TEMPLATE = '''\
"""Self-contained Hugging Face Spaces entrypoint for Shared Diary MCP v{version}."""

from __future__ import annotations

import base64
import io
import os
import sys
import tempfile
from pathlib import Path
import zipfile


try:
    import spaces
except ImportError:
    class _SpacesFallback:
        @staticmethod
        def GPU(function):
            return function

    spaces = _SpacesFallback()


@spaces.GPU
def zero_gpu_probe():
    return {{"ok": True, "message": "ZeroGPU hook registered"}}


VERSION = "{version}"
BUILD_ROOT = Path(tempfile.gettempdir()) / f"shared-diary-mcp-{{VERSION}}"
BUNDLE_B85 = """
{bundle}
"""


def _prepare_source() -> None:
    marker = BUILD_ROOT / ".ready"
    if marker.exists() and marker.read_text(encoding="utf-8").strip() == VERSION:
        return
    BUILD_ROOT.mkdir(parents=True, exist_ok=True)
    payload = base64.b85decode("".join(BUNDLE_B85.split()))
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        archive.extractall(BUILD_ROOT)
    marker.write_text(VERSION, encoding="utf-8")


_prepare_source()
sys.path.insert(0, str(BUILD_ROOT / "src"))

from shared_diary.mcp_server import app  # noqa: E402


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    try:
        from spaces.zero import startup as zero_gpu_startup
    except (ImportError, AttributeError):
        pass
    else:
        zero_gpu_startup()

    import uvicorn

    uvicorn.run(
        app,
        host="0.0.0.0",
        port=port,
        access_log=False,
    )
'''


def project_version() -> str:
    namespace: dict[str, str] = {}
    init_path = PACKAGE_ROOT / "__init__.py"
    for line in init_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("__version__ = "):
            exec(line, {}, namespace)
            return namespace["__version__"]
    raise RuntimeError("shared_diary.__version__ was not found")


def source_archive() -> bytes:
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(PACKAGE_ROOT.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                archive.write(path, path.relative_to(ROOT).as_posix())
    return stream.getvalue()


def build(output_dir: Path) -> tuple[Path, Path]:
    version = project_version()
    encoded = base64.b85encode(source_archive()).decode("ascii")
    bundle = "\n".join(textwrap.wrap(encoded, width=100))
    output_dir.mkdir(parents=True, exist_ok=True)

    app_path = output_dir / "app.py"
    requirements_path = output_dir / "requirements.txt"
    app_path.write_text(
        APP_TEMPLATE.format(version=version, bundle=bundle),
        encoding="utf-8",
    )
    requirements_path.write_text(
        (ROOT / "requirements.txt").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    return app_path, requirements_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "dist" / "huggingface",
    )
    args = parser.parse_args()
    for path in build(args.output_dir):
        print(path)


if __name__ == "__main__":
    main()
