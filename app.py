"""Shared Diary source entrypoint. A release build can embed the package."""
from __future__ import annotations

import os
from pathlib import Path
import sys

try:
    import spaces
except ImportError:
    spaces = None

if spaces is not None:
    @spaces.GPU
    def zero_gpu_probe():
        return {"ok": True, "message": "ZeroGPU hook registered"}

BUNDLE = None
UPGRADE = False
root = Path(__file__).resolve().parent
if BUNDLE is not None:
    import base64
    import io
    import tempfile
    import zipfile
    unpacked = tempfile.TemporaryDirectory(prefix="shared-diary-code-")
    root = Path(unpacked.name)
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(BUNDLE))) as bundle:
        bundle.extractall(root)
sys.path.insert(0, str(root / "src"))

if UPGRADE:
    from shared_diary.upgrade import check_existing
    check_existing(Path(os.environ.get("DIARY_DB_PATH", "data/shared-diary.sqlite3")))

from shared_diary.mcp_server import app

if __name__ == "__main__":
    try:
        from spaces.zero import startup as zero_gpu_startup
    except (ImportError, AttributeError):
        pass
    else:
        zero_gpu_startup()
    import uvicorn
    uvicorn.run(app, host=os.environ.get("HOST", "0.0.0.0"),
                port=int(os.environ.get("PORT", "7860")), access_log=False)

