"""
Cross-platform PyInstaller build script for GuitarTab Studio's FastAPI + Basic Pitch
ONNX transcription backend.

Produces a standalone --onedir bundle at:
  backend/dist/transcribe-server/transcribe-server(.exe)
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
ENTRY_SCRIPT = BACKEND_DIR / "server_entry.py"
DIST_DIR = BACKEND_DIR / "dist"
BUILD_DIR = BACKEND_DIR / "build"
BUNDLE_NAME = "transcribe-server"


def build() -> None:
    if not ENTRY_SCRIPT.exists():
        raise FileNotFoundError(f"Entry script not found: {ENTRY_SCRIPT}")

    # Clean previous bundle output so stale files are never packaged
    bundle_out = DIST_DIR / BUNDLE_NAME
    if bundle_out.exists():
        shutil.rmtree(bundle_out)

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onedir",
        "--name",
        BUNDLE_NAME,
        "--distpath",
        str(DIST_DIR),
        "--workpath",
        str(BUILD_DIR),
        "--specpath",
        str(BACKEND_DIR),
        # Bundle Basic Pitch ONNX model weights & audio DSP data files
        "--collect-data",
        "basic_pitch",
        "--collect-data",
        "librosa",
        "--collect-data",
        "resampy",
        "--collect-data",
        "pretty_midi",
        "--collect-all",
        "onnxruntime",
        "--collect-binaries",
        "soundfile",
        "--collect-data",
        "_soundfile_data",
        "--collect-binaries",
        "_soundfile_data",
        # FastAPI / Uvicorn dynamic imports
        "--hidden-import",
        "uvicorn.logging",
        "--hidden-import",
        "uvicorn.loops",
        "--hidden-import",
        "uvicorn.loops.auto",
        "--hidden-import",
        "uvicorn.protocols",
        "--hidden-import",
        "uvicorn.protocols.http",
        "--hidden-import",
        "uvicorn.protocols.http.auto",
        "--hidden-import",
        "uvicorn.protocols.http.h11_impl",
        "--hidden-import",
        "uvicorn.protocols.websockets",
        "--hidden-import",
        "uvicorn.protocols.websockets.auto",
        "--hidden-import",
        "uvicorn.lifespan",
        "--hidden-import",
        "uvicorn.lifespan.on",
        "--hidden-import",
        "multipart",
        "--hidden-import",
        "python_multipart",
        "--hidden-import",
        "scipy.special._cdflib",
        "--hidden-import",
        "sklearn.utils._typedefs",
        # Exclude heavy unused libraries to keep installer compact
        "--exclude-module",
        "tensorflow",
        "--exclude-module",
        "torch",
        "--exclude-module",
        "matplotlib",
        "--exclude-module",
        "tkinter",
        "--exclude-module",
        "pytest",
        str(ENTRY_SCRIPT),
    ]

    print(f"[build_backend] Building {BUNDLE_NAME} into {bundle_out}...")
    subprocess.check_call(cmd, cwd=str(BACKEND_DIR))

    exe_name = f"{BUNDLE_NAME}.exe" if sys.platform == "win32" else BUNDLE_NAME
    exe_path = bundle_out / exe_name
    if not exe_path.exists():
        raise RuntimeError(f"Expected frozen executable not found at {exe_path}")

    print(f"[build_backend] Success! Built standalone bundle at: {exe_path}")


if __name__ == "__main__":
    build()
