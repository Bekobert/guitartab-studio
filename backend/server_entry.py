"""Frozen PyInstaller entrypoint for the GuitarTab Studio transcription server."""

from __future__ import annotations

import multiprocessing

from app.main import run_server

if __name__ == "__main__":
    multiprocessing.freeze_support()
    run_server()
